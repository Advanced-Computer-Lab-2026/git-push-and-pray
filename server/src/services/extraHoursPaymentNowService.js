import crypto from 'node:crypto';
import mongoose from 'mongoose';
import {
  COORDINATOR_DECISIONS,
  EXTRA_HOURS_CURRENCY,
  EXTRA_HOURS_STATUSES,
  MAX_TOTAL_HOURS,
  SETTLEMENT_STATUSES,
} from '../constants/extraHours.js';
import { computeScheduleSelectedHours } from '../utils/creditHours.js';
import { CREDIT_LIMITS } from '../constants/scheduleStatus.js';
import Course from '../models/Course.js';
import CourseOffering from '../models/CourseOffering.js';
import ExtraHoursPayment from '../models/ExtraHoursPayment.js';
import ExtraHoursRequest from '../models/ExtraHoursRequest.js';
import Schedule from '../models/Schedule.js';
import StudentProfile from '../models/StudentProfile.js';
import StudentSchedule from '../models/StudentSchedule.js';
import Wallet from '../models/Wallet.js';
import WalletTransaction from '../models/WalletTransaction.js';
import { AppError } from '../utils/AppError.js';
import { presentApprovedRequest } from './extraHoursRequestService.js';
import { NOTIFICATION_EVENT_TYPES } from '../constants/notificationEvents.js';
import { dispatchStudentNotification } from './notificationService.js';

/**
 * Req 91: An Advising Student chooses their wallet or a third-party payment gateway
 * and pays the approved extra-hours amount now.
 *
 * Rules:
 * - Wallet payment requires a sufficient balance; split payments are not required.
 * - The gateway is a sandbox, and the platform must NOT store card numbers, CVVs or gateway passwords.
 * - Apply the approved hours and courses ONLY after successful payment.
 */

const VALID_METHODS = ['wallet', 'gateway'];

const roundMoney = (value) => Math.round(Number(value || 0) * 100) / 100;

function generateTransactionReference(method) {
  const prefix = method === 'wallet' ? 'WLT' : 'GTW';
  const stamp = Date.now().toString(36).toUpperCase();
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `${prefix}-${stamp}-${rand}`;
}

function validateSandboxGatewayInput(gatewayDetails = {}) {
  const cardholderName = String(gatewayDetails.cardholderName ?? '').trim();
  const digits = String(gatewayDetails.cardNumber ?? '').replace(/\D/g, '');
  const expiry = String(gatewayDetails.expiry ?? '').trim();
  const cvv = String(gatewayDetails.cvv ?? '').trim();

  if (!cardholderName || !/^[A-Za-z][A-Za-z\s.'-]{1,79}$/.test(cardholderName)) {
    throw new AppError('A valid cardholder name (letters only) is required for gateway payment.', 400);
  }
  if (!/^\d{16}$/.test(digits)) {
    throw new AppError('A valid 16-digit sandbox card number is required.', 400);
  }
  if (!/^(0[1-9]|1[0-2])\/\d{2}$/.test(expiry)) {
    throw new AppError('Expiry date must be in MM/YY format.', 400);
  }
  if (!/^\d{3,4}$/.test(cvv)) {
    throw new AppError('A valid 3-or-4-digit numeric CVV is required.', 400);
  }

  // Only return non-sensitive masked last 4 digits; discard full cardNumber, cvv, and any password.
  return {
    cardLast4: digits.slice(-4),
  };
}

/**
 * Activates the approved extra credit hours on the student's profile and adds any
 * approved courses to the student's schedule if not already present.
 */
export async function applyApprovedHoursAndCourses(request, profile) {
  const rawCourses =
    Array.isArray(request.courses) && request.courses.length > 0
      ? request.courses
      : Array.isArray(request.requestedCourses)
        ? request.requestedCourses
        : [];
  const totalHours =
    Number(request.totalHours ?? request.totalRequestedHours) ||
    rawCourses.reduce((sum, c) => sum + (Number(c.creditHours) || 0), 0);
  const baseAllowance = Number(profile?.approvedCreditHourLimit) || Number(request.standardAllowance) || CREDIT_LIMITS.max;
  const newLimit = Math.min(MAX_TOTAL_HOURS, baseAllowance + totalHours);

  await StudentProfile.updateOne(
    { _id: request.studentProfile },
    {
      $max: { approvedCreditHourLimit: newLimit },
      $pull: { pendingRequestTypes: 'Extra Hours' },
    },
  );

  const normalizedCourses = rawCourses.map((c) => {
    const code = String(c.code || c.courseCode || '').trim().toUpperCase();
    const name = String(c.name || c.courseTitle || code || 'Course').trim();
    const creditHours = Number(c.creditHours) || 0;
    const directId = c.course?._id || c.course || null;
    return {
      course: directId && mongoose.isValidObjectId(directId) ? directId : null,
      code,
      name,
      creditHours,
    };
  });

  const missingCodes = normalizedCourses.filter((c) => !c.course && c.code).map((c) => c.code);
  if (missingCodes.length > 0) {
    const matchedCourses = await Course.find({ code: { $in: missingCodes } }).select('_id code').lean();
    const idByCode = new Map(matchedCourses.map((c) => [String(c.code).trim().toUpperCase(), c._id]));
    for (const item of normalizedCourses) {
      if (!item.course && item.code && idByCode.has(item.code)) {
        item.course = idByCode.get(item.code);
      }
    }
  }

  const requestTermId = request.term?._id ?? request.term ?? null;

  // Add approved courses to the advisor-built Schedule (if one exists) and StudentSchedule (if one exists).
  let draftSchedule = requestTermId
    ? await Schedule.findOne({ student: request.studentProfile, term: requestTermId }).sort({ updatedAt: -1 })
    : null;
  if (!draftSchedule) {
    draftSchedule = await Schedule.findOne({ student: request.studentProfile }).sort({ updatedAt: -1 });
  }

  const courseIds = normalizedCourses.map((c) => c.course).filter(Boolean);
  const targetOfferingTerm = draftSchedule?.term || requestTermId;
  let offerings = courseIds.length
    ? await CourseOffering.find({
        course: { $in: courseIds },
        ...(targetOfferingTerm ? { term: targetOfferingTerm } : {}),
        published: true,
      }).lean()
    : [];
  if (courseIds.length > 0 && offerings.length < courseIds.length) {
    const fallbackOfferings = await CourseOffering.find({
      course: { $in: courseIds },
      published: true,
    })
      .sort({ updatedAt: -1 })
      .lean();
    const seen = new Set(offerings.map((o) => String(o.course)));
    for (const off of fallbackOfferings) {
      if (!seen.has(String(off.course))) {
        offerings.push(off);
        seen.add(String(off.course));
      }
    }
  }
  const offeringByCourseId = new Map(offerings.map((o) => [String(o.course), o]));

  if (draftSchedule) {
    const existingOfferingIds = new Set((draftSchedule.entries || []).map((e) => String(e.courseOffering)));
    let addedToSchedule = false;
    for (const item of normalizedCourses) {
      const offering = item.course ? offeringByCourseId.get(String(item.course)) : null;
      if (offering && !existingOfferingIds.has(String(offering._id))) {
        draftSchedule.entries.push({ courseOffering: offering._id, course: item.course, assignedSlots: [] });
        existingOfferingIds.add(String(offering._id));
        addedToSchedule = true;
      }
    }
    if (addedToSchedule) {
      draftSchedule.selectedCreditHours = await computeScheduleSelectedHours(draftSchedule.toObject(), profile);
      await draftSchedule.save();
    }
  }

  let studentSchedule = null;
  if (!draftSchedule?.bachelorProjectSeason) {
    studentSchedule = requestTermId
      ? await StudentSchedule.findOne({
          studentProfile: request.studentProfile,
          termId: requestTermId,
        }).sort({ updatedAt: -1 })
      : null;
    if (!studentSchedule) {
      studentSchedule = await StudentSchedule.findOne({
        studentProfile: request.studentProfile,
      }).sort({ updatedAt: -1 });
    }
  }
  if (studentSchedule) {
    const existingCodes = new Set((studentSchedule.courses || []).map((c) => String(c.courseCode).trim().toUpperCase()));
    let addedToStudentSchedule = false;
    for (const item of normalizedCourses) {
      const codeKey = String(item.code).trim().toUpperCase();
      if (codeKey && !existingCodes.has(codeKey)) {
        studentSchedule.courses.push({
          courseCode: item.code,
          courseName: item.name,
          creditHours: item.creditHours,
          slots: [],
        });
        existingCodes.add(codeKey);
        addedToStudentSchedule = true;
      }
    }
    if (addedToStudentSchedule) {
      await studentSchedule.save();
    }
  }

  return {
    approvedCreditHourLimit: newLimit,
    appliedCourses: normalizedCourses.map((c) => ({
      code: c.code,
      name: c.name,
      creditHours: c.creditHours,
    })),
  };
}

export async function payApprovedExtraHoursNow(userId, requestId, payload = {}) {
  if (!userId || !mongoose.isValidObjectId(userId)) {
    throw new AppError('Authenticated student ID is missing or invalid.', 401);
  }
  if (!mongoose.isValidObjectId(requestId)) {
    throw new AppError('Invalid extra-hours request ID.', 400);
  }

  const method = String(payload.method ?? '').trim().toLowerCase();
  if (!VALID_METHODS.includes(method)) {
    throw new AppError('Invalid payment method. Choose "wallet" or "gateway".', 400);
  }

  if (mongoose.connection.readyState !== 1) {
    throw new AppError('Database is not connected.', 503);
  }

  const request = await ExtraHoursRequest.findOne({
    _id: requestId,
    student: userId,
    coordinatorDecision: { $in: [COORDINATOR_DECISIONS.APPROVED, 'Approved', 'approved'] },
  })
    .populate('advisor', 'fullName email')
    .populate('decidedBy', 'fullName email')
    .populate('term', 'academicYear season');

  if (!request) {
    throw new AppError('Approved extra-hours request not found.', 404);
  }

  if (request.status !== EXTRA_HOURS_STATUSES.AWAITING_PAYMENT_CHOICE) {
    throw new AppError(
      `This extra-hours request cannot be paid now because its status is "${request.status}".`,
      409,
    );
  }

  const presented = presentApprovedRequest(request.toObject());
  const amountDue = roundMoney(presented.totalCost);
  if (amountDue <= 0) {
    throw new AppError('Approved request amount must be greater than zero.', 400);
  }

  const transactionReference = generateTransactionReference(method);
  let cardLast4 = null;
  let walletBalanceAfter = null;

  if (method === 'wallet') {
    const wallet = await Wallet.findOne({ student: userId }).lean();
    const currentBalance = roundMoney(wallet?.balance ?? 0);
    if (!wallet || currentBalance < amountDue) {
      await dispatchStudentNotification({
        eventType: NOTIFICATION_EVENT_TYPES.EXTRA_HOURS_PAYMENT_FAILED,
        recipientId: userId,
        resourceId: request._id,
      });
      throw new AppError(
        `Insufficient wallet balance. Available: EGP ${currentBalance.toFixed(2)}, required: EGP ${amountDue.toFixed(2)}. Split payments are not supported.`,
        409,
      );
    }

    // Atomically deduct from wallet only if balance >= amountDue
    const updatedWallet = await Wallet.findOneAndUpdate(
      { _id: wallet._id, student: userId, balance: { $gte: amountDue } },
      { $inc: { balance: -amountDue } },
      { new: true },
    ).lean();

    if (!updatedWallet) {
      await dispatchStudentNotification({
        eventType: NOTIFICATION_EVENT_TYPES.EXTRA_HOURS_PAYMENT_FAILED,
        recipientId: userId,
        resourceId: request._id,
      });
      throw new AppError('Insufficient wallet balance to complete this payment.', 409);
    }

    walletBalanceAfter = roundMoney(updatedWallet.balance);

    await WalletTransaction.create({
      wallet: updatedWallet._id,
      student: userId,
      type: 'payment_debit',
      amount: amountDue,
      currency: EXTRA_HOURS_CURRENCY,
      relatedRequest: String(request._id),
      relatedPayment: transactionReference,
      resultingBalance: walletBalanceAfter,
    });
  } else {
    const validatedGateway = validateSandboxGatewayInput(payload.gatewayDetails);
    cardLast4 = validatedGateway.cardLast4;
  }

  const payment = await ExtraHoursPayment.create({
    request: request._id,
    student: userId,
    studentProfile: request.studentProfile,
    method,
    amount: amountDue,
    currency: request.currency || EXTRA_HOURS_CURRENCY,
    status: 'paid',
    transactionReference,
    cardLast4,
    paidAt: new Date(),
  });

  request.settlementOption = 'pay_now';
  request.settlementStatus = SETTLEMENT_STATUSES.PAID;
  request.status = EXTRA_HOURS_STATUSES.PAID;
  await request.save();

  const profile = await StudentProfile.findById(request.studentProfile).lean();
  const activation = await applyApprovedHoursAndCourses(request, profile);
  await dispatchStudentNotification({
    eventType: NOTIFICATION_EVENT_TYPES.EXTRA_HOURS_PAYMENT_SUCCEEDED,
    recipientId: userId,
    resourceId: request._id,
  });

  return {
    request: presentApprovedRequest(request.toObject()),
    payment: {
      id: String(payment._id),
      method: payment.method,
      amount: payment.amount,
      currency: payment.currency,
      status: payment.status,
      transactionReference: payment.transactionReference,
      cardLast4: payment.cardLast4,
      paidAt: payment.paidAt,
      walletBalanceAfter,
    },
    activation,
  };
}
