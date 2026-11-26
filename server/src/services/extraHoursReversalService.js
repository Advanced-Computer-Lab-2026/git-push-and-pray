import crypto from 'node:crypto';
import mongoose from 'mongoose';
import AcademicTerm from '../models/AcademicTerm.js';
import Course from '../models/Course.js';
import CourseOffering from '../models/CourseOffering.js';
import ExtraHoursDeferredCharge from '../models/ExtraHoursDeferredCharge.js';
import ExtraHoursPayment from '../models/ExtraHoursPayment.js';
import ExtraHoursRequest from '../models/ExtraHoursRequest.js';
import Schedule from '../models/Schedule.js';
import StudentProfile from '../models/StudentProfile.js';
import StudentSchedule from '../models/StudentSchedule.js';
import User from '../models/User.js';
import Wallet from '../models/Wallet.js';
import WalletTransaction from '../models/WalletTransaction.js';
import {
  COORDINATOR_DECISIONS,
  EXTRA_HOURS_CURRENCY,
  EXTRA_HOURS_STATUSES,
  SETTLEMENT_STATUSES,
} from '../constants/extraHours.js';
import { CREDIT_LIMITS } from '../constants/scheduleStatus.js';
import { ROLES } from '../constants/roles.js';
import { AppError } from '../utils/AppError.js';
import { applyApprovedHoursAndCourses } from './extraHoursPaymentNowService.js';

/**
 * Req 102: Coordinator / Administrator refunds a paid extra-hours charge or cancels
 * an unpaid deferred charge for an eligible cancelled request.
 *
 * Rules:
 * - A paid amount is refunded to the student's wallet and cannot be refunded twice.
 * - An unpaid deferred charge is removed from the next installment without crediting the wallet.
 * - In both cases, revoke the related extra hours and unapplied schedule additions and retain the reversal history.
 */

const roundMoney = (value) => Math.round(Number(value || 0) * 100) / 100;

function ensureStaffViewer(viewer) {
  const viewerId = viewer?._id || viewer?.id || viewer?.userId;
  const role = viewer?.role;
  if (!viewerId || !mongoose.isValidObjectId(viewerId)) {
    throw new AppError('Authentication required.', 401);
  }
  if (role !== ROLES.COORDINATOR && role !== ROLES.ADMINISTRATOR) {
    throw new AppError('Forbidden: insufficient permissions.', 403);
  }
  if (mongoose.connection.readyState !== 1) {
    throw new AppError('Database is not connected.', 503);
  }
  return { viewerId, role };
}

/**
 * Revokes the extra credit hours on the student's profile and removes the request's
 * unapplied schedule course additions from both Schedule and StudentSchedule.
 */
export async function revokeApprovedHoursAndScheduleAdditions(requestDoc) {
  const rawCourses = requestDoc.courses?.length
    ? requestDoc.courses
    : requestDoc.requestedCourses || [];
  const revokedHours = Number(requestDoc.totalHours ?? requestDoc.totalRequestedHours ?? 0);
  const revokedCourseCodes = rawCourses
    .map((c) => String(c.code || c.courseCode || '').trim())
    .filter(Boolean);

  const profile = await StudentProfile.findById(requestDoc.studentProfile).lean();
  const minBaseline = Number(requestDoc.standardAllowance) || CREDIT_LIMITS.max;
  const currentLimit = Number(profile?.approvedCreditHourLimit) || minBaseline;
  const updatedLimit = Math.max(minBaseline, currentLimit - revokedHours);

  if (profile) {
    await StudentProfile.updateOne(
      { _id: profile._id },
      { $set: { approvedCreditHourLimit: updatedLimit } },
    );
  }

  // Resolve all Course IDs (both direct refs and by course code) and their CourseOfferings
  const directCourseIds = rawCourses.map((c) => c.course).filter(Boolean);
  const codeDocs = revokedCourseCodes.length
    ? await Course.find({ code: { $in: revokedCourseCodes } }).select('_id').lean()
    : [];
  const allCourseIds = [
    ...directCourseIds,
    ...codeDocs.map((d) => d._id),
  ];

  let offeringIds = [];
  if (allCourseIds.length > 0) {
    const offerings = await CourseOffering.find({
      course: { $in: allCourseIds },
    })
      .select('_id')
      .lean();
    offeringIds = offerings.map((o) => o._id);
  }

  const draftSchedule = await Schedule.findOne({ student: requestDoc.studentProfile })
    .sort({ updatedAt: -1 })
    .select('_id')
    .lean();
  if (draftSchedule && (offeringIds.length > 0 || allCourseIds.length > 0)) {
    const pullConditions = [];
    if (offeringIds.length > 0) pullConditions.push({ courseOffering: { $in: offeringIds } });
    if (allCourseIds.length > 0) pullConditions.push({ course: { $in: allCourseIds } });
    await Schedule.updateOne(
      { _id: draftSchedule._id },
      { $pull: { entries: { $or: pullConditions } } },
    );
  }

  // Remove related courses by courseCode from StudentSchedule if present.
  const upperCodes = new Set(revokedCourseCodes.map((c) => c.toUpperCase()));
  const studentSchedule = await StudentSchedule.findOne({
    studentProfile: requestDoc.studentProfile,
  })
    .sort({ updatedAt: -1 })
    .select('_id courses')
    .lean();
  if (studentSchedule && upperCodes.size > 0) {
    const filteredCourses = (studentSchedule.courses || []).filter(
      (c) => !upperCodes.has(String(c.courseCode).trim().toUpperCase()),
    );
    await StudentSchedule.updateOne(
      { _id: studentSchedule._id },
      { $set: { courses: filteredCourses } },
    );
  }

  return {
    revokedHours,
    revokedCourses: revokedCourseCodes,
    approvedCreditHourLimitAfter: updatedLimit,
  };
}

export async function listReversibleFinancialRecords(viewer) {
  ensureStaffViewer(viewer);

  const [payments, deferredCharges] = await Promise.all([
    ExtraHoursPayment.find({})
      .populate({
        path: 'request',
        select: 'courses totalHours totalCost currency status settlementOption settlementStatus reversalHistory',
        model: ExtraHoursRequest,
      })
      .populate({ path: 'student', select: 'fullName email', model: User })
      .populate({ path: 'studentProfile', select: 'studentId major approvedCreditHourLimit', model: StudentProfile })
      .sort({ paidAt: -1, createdAt: -1, _id: -1 })
      .lean(),
    ExtraHoursDeferredCharge.find({})
      .populate({
        path: 'request',
        select: 'courses totalHours totalCost currency status settlementOption settlementStatus reversalHistory',
        model: ExtraHoursRequest,
      })
      .populate({ path: 'student', select: 'fullName email', model: User })
      .populate({ path: 'studentProfile', select: 'studentId major approvedCreditHourLimit', model: StudentProfile })
      .sort({ confirmedAt: -1, createdAt: -1, _id: -1 })
      .lean(),
  ]);

  const paymentItems = payments.map((p) => {
    const isPaid = p.status === 'paid' && p.request?.status !== EXTRA_HOURS_STATUSES.REFUNDED;
    const isRefunded = p.status === 'refunded' || p.request?.status === EXTRA_HOURS_STATUSES.REFUNDED;
    let ineligibleReason = null;
    if (!isPaid) {
      ineligibleReason = isRefunded
        ? 'Paid charge has already been refunded to the student wallet and cannot be refunded twice.'
        : `Payment status is "${p.status}" — only a paid charge can be refunded.`;
    }

    return {
      id: String(p._id),
      recordType: 'payment',
      requestId: p.request?._id ? String(p.request._id) : String(p.request || ''),
      student: {
        id: p.student?._id ? String(p.student._id) : String(p.student || ''),
        fullName: p.student?.fullName || 'Advising Student',
        email: p.student?.email || '',
        studentId: p.studentProfile?.studentId || '—',
      },
      courses: (p.request?.courses || []).map((c) => ({
        code: c.code,
        name: c.name,
        creditHours: c.creditHours,
      })),
      totalHours: p.request?.totalHours || 0,
      amount: p.amount,
      currency: p.currency || EXTRA_HOURS_CURRENCY,
      settlementOption: 'pay_now',
      settlementOptionLabel: p.method === 'wallet' ? 'Pay Now (Wallet)' : 'Pay Now (Gateway)',
      reference: p.transactionReference,
      status: isRefunded ? 'Refunded' : p.status === 'paid' ? 'Paid' : p.status === 'failed' ? 'Failed' : 'Cancelled',
      relevantDate: p.refundedAt || p.paidAt || p.createdAt,
      canRefund: isPaid,
      canCancelDeferred: false,
      ineligibleReason,
      reversalHistory: p.request?.reversalHistory || [],
    };
  });

  const deferredItems = deferredCharges.map((d) => {
    const isOutstanding = d.status === 'outstanding';
    const isCancelled = d.status === 'cancelled';
    let ineligibleReason = null;
    if (!isOutstanding) {
      ineligibleReason = isCancelled
        ? 'Unpaid deferred charge has already been cancelled and removed from the next installment.'
        : 'Deferred charge is already settled — only an unpaid deferred charge can be cancelled.';
    }

    return {
      id: String(d._id),
      recordType: 'deferred_charge',
      requestId: d.request?._id ? String(d.request._id) : String(d.request || ''),
      student: {
        id: d.student?._id ? String(d.student._id) : String(d.student || ''),
        fullName: d.student?.fullName || 'Advising Student',
        email: d.student?.email || '',
        studentId: d.studentProfile?.studentId || '—',
      },
      courses: (d.request?.courses || []).map((c) => ({
        code: c.code,
        name: c.name,
        creditHours: c.creditHours,
      })),
      totalHours: d.request?.totalHours || 0,
      amount: d.amountDue,
      currency: d.currency || EXTRA_HOURS_CURRENCY,
      settlementOption: 'next_installment',
      settlementOptionLabel: `Deferred (${d.installmentLabel})`,
      reference: d.deferredChargeReference,
      status: isCancelled ? 'Cancelled' : isOutstanding ? 'Deferred to Next Installment' : 'Settled',
      relevantDate: d.cancelledAt || d.confirmedAt || d.createdAt,
      canRefund: false,
      canCancelDeferred: isOutstanding,
      ineligibleReason,
      reversalHistory: d.request?.reversalHistory || [],
    };
  });

  return [...paymentItems, ...deferredItems].sort(
    (a, b) => new Date(b.relevantDate || 0) - new Date(a.relevantDate || 0),
  );
}

export async function refundPaidExtraHoursCharge(viewer, targetId, payload = {}) {
  const { viewerId, role } = ensureStaffViewer(viewer);
  if (!targetId || !mongoose.isValidObjectId(targetId)) {
    throw new AppError('Invalid payment or request ID.', 400);
  }

  const reason = String(payload.reason ?? 'Eligible cancelled extra-hours request refund.').trim();

  // Support passing either the ExtraHoursPayment._id or the ExtraHoursRequest._id
  let payment = await ExtraHoursPayment.findById(targetId).lean();
  if (!payment) {
    payment = await ExtraHoursPayment.findOne({
      request: targetId,
      status: { $in: ['paid', 'refunded'] },
    })
      .sort({ paidAt: -1, createdAt: -1 })
      .lean();
  }

  if (!payment) {
    throw new AppError('Paid extra-hours payment record not found.', 404);
  }

  const requestDoc = await ExtraHoursRequest.findById(payment.request);
  if (!requestDoc) {
    throw new AppError('Related extra-hours request not found.', 404);
  }

  if (
    payment.status === 'refunded' ||
    requestDoc.status === EXTRA_HOURS_STATUSES.REFUNDED ||
    requestDoc.settlementStatus === SETTLEMENT_STATUSES.REFUNDED
  ) {
    throw new AppError(
      'This paid extra-hours charge has already been refunded and cannot be refunded twice.',
      409,
    );
  }

  if (payment.status !== 'paid') {
    throw new AppError('Only a paid extra-hours charge can be refunded.', 409);
  }

  const now = new Date();
  const updatedPayment = await ExtraHoursPayment.findOneAndUpdate(
    { _id: payment._id, status: 'paid' },
    {
      $set: {
        status: 'refunded',
        refundedAt: now,
        refundedBy: viewerId,
        refundReason: reason,
      },
    },
    { new: true },
  ).lean();

  if (!updatedPayment) {
    throw new AppError(
      'This paid extra-hours charge has already been refunded and cannot be refunded twice.',
      409,
    );
  }

  const refundAmount = roundMoney(payment.amount);

  // Credit the student's wallet
  const updatedWallet = await Wallet.findOneAndUpdate(
    { student: payment.student },
    {
      $inc: { balance: refundAmount },
      $setOnInsert: { currency: payment.currency || EXTRA_HOURS_CURRENCY },
    },
    { new: true, upsert: true, setDefaultsOnInsert: true },
  ).lean();

  const resultingBalance = roundMoney(updatedWallet.balance);

  const walletTx = await WalletTransaction.create({
    wallet: updatedWallet._id,
    student: payment.student,
    type: 'refund_credit',
    amount: refundAmount,
    currency: payment.currency || EXTRA_HOURS_CURRENCY,
    relatedRequest: String(requestDoc._id),
    relatedPayment: payment.transactionReference,
    resultingBalance,
  });

  // Revoke extra hours and unapplied schedule course additions
  const revocation = await revokeApprovedHoursAndScheduleAdditions(requestDoc);

  const reversalEntry = {
    action: 'refund_paid_charge',
    reference: payment.transactionReference,
    amount: refundAmount,
    currency: payment.currency || EXTRA_HOURS_CURRENCY,
    walletCredited: true,
    resultingWalletBalance: resultingBalance,
    revokedHours: revocation.revokedHours,
    revokedCourses: revocation.revokedCourses,
    reason,
    reversedBy: viewerId,
    reversedByRole: role,
    reversedAt: now,
  };

  await ExtraHoursRequest.updateOne(
    { _id: requestDoc._id },
    {
      $set: {
        status: EXTRA_HOURS_STATUSES.REFUNDED,
        settlementStatus: SETTLEMENT_STATUSES.REFUNDED,
      },
      $push: { reversalHistory: reversalEntry },
    },
  );

  return {
    action: 'refund_paid_charge',
    payment: {
      id: String(updatedPayment._id),
      transactionReference: updatedPayment.transactionReference,
      amount: updatedPayment.amount,
      currency: updatedPayment.currency,
      status: 'Refunded',
      refundedAt: updatedPayment.refundedAt,
    },
    walletCredit: {
      transactionId: String(walletTx._id),
      creditedAmount: refundAmount,
      resultingBalance,
    },
    revocation,
    reversalEntry,
  };
}

export async function cancelUnpaidDeferredExtraHoursCharge(viewer, targetId, payload = {}) {
  const { viewerId, role } = ensureStaffViewer(viewer);
  if (!targetId || !mongoose.isValidObjectId(targetId)) {
    throw new AppError('Invalid deferred charge or request ID.', 400);
  }

  const reason = String(
    payload.reason ?? 'Eligible cancelled extra-hours request deferred-charge removal.',
  ).trim();

  // Support passing either ExtraHoursDeferredCharge._id or ExtraHoursRequest._id
  let deferred = await ExtraHoursDeferredCharge.findById(targetId).lean();
  if (!deferred) {
    deferred = await ExtraHoursDeferredCharge.findOne({ request: targetId }).lean();
  }

  if (!deferred) {
    throw new AppError('Deferred extra-hours charge not found.', 404);
  }

  const requestDoc = await ExtraHoursRequest.findById(deferred.request);
  if (!requestDoc) {
    throw new AppError('Related extra-hours request not found.', 404);
  }

  if (
    deferred.status === 'cancelled' ||
    requestDoc.status === EXTRA_HOURS_STATUSES.CANCELLED ||
    requestDoc.settlementStatus === SETTLEMENT_STATUSES.CANCELLED
  ) {
    throw new AppError(
      'This unpaid deferred charge has already been cancelled and removed from the next installment.',
      409,
    );
  }

  if (deferred.status !== 'outstanding') {
    throw new AppError('Only an unpaid (outstanding) deferred charge can be cancelled.', 409);
  }

  const now = new Date();
  const updatedDeferred = await ExtraHoursDeferredCharge.findOneAndUpdate(
    { _id: deferred._id, status: 'outstanding' },
    {
      $set: {
        status: 'cancelled',
        cancelledAt: now,
        cancelledBy: viewerId,
        cancelReason: reason,
      },
    },
    { new: true },
  ).lean();

  if (!updatedDeferred) {
    throw new AppError(
      'This unpaid deferred charge has already been cancelled and removed from the next installment.',
      409,
    );
  }

  // Rule: An unpaid deferred charge is removed from the next installment WITHOUT crediting the wallet.
  // Revoke extra hours and unapplied schedule course additions
  const revocation = await revokeApprovedHoursAndScheduleAdditions(requestDoc);

  const reversalEntry = {
    action: 'cancel_deferred_charge',
    reference: deferred.deferredChargeReference,
    amount: roundMoney(deferred.amountDue),
    currency: deferred.currency || EXTRA_HOURS_CURRENCY,
    walletCredited: false,
    resultingWalletBalance: null,
    revokedHours: revocation.revokedHours,
    revokedCourses: revocation.revokedCourses,
    reason,
    reversedBy: viewerId,
    reversedByRole: role,
    reversedAt: now,
  };

  await ExtraHoursRequest.updateOne(
    { _id: requestDoc._id },
    {
      $set: {
        status: EXTRA_HOURS_STATUSES.CANCELLED,
        settlementStatus: SETTLEMENT_STATUSES.CANCELLED,
      },
      $push: { reversalHistory: reversalEntry },
    },
  );

  return {
    action: 'cancel_deferred_charge',
    deferredCharge: {
      id: String(updatedDeferred._id),
      deferredChargeReference: updatedDeferred.deferredChargeReference,
      installmentLabel: updatedDeferred.installmentLabel,
      amountDue: updatedDeferred.amountDue,
      currency: updatedDeferred.currency,
      status: 'Cancelled',
      cancelledAt: updatedDeferred.cancelledAt,
    },
    walletCredit: null,
    revocation,
    reversalEntry,
  };
}

export async function createSampleReversibleCharges(viewer) {
  const { viewerId } = ensureStaffViewer(viewer);

  const profile = await StudentProfile.findOne({}).sort({ studentId: 1 }).lean();
  if (!profile) {
    throw new AppError('No student profile found to create sample financial records.', 404);
  }
  const advisor = await User.findOne({ role: ROLES.ADVISOR }).lean();
  const term = await AcademicTerm.findOne({}).sort({ createdAt: -1 }).lean();
  const stamp = crypto.randomBytes(2).toString('hex').toUpperCase();

  // 1. Create a sample Paid request + payment
  const paidReq = await ExtraHoursRequest.create({
    student: profile.user,
    studentProfile: profile._id,
    advisor: advisor?._id || viewerId,
    term: term?._id || null,
    courses: [
      {
        code: 'CSEN 602',
        name: 'Operating Systems',
        creditHours: 2,
        isRepeated: false,
        pricePerHour: 800,
        subtotal: 1600,
      },
    ],
    totalHours: 2,
    totalCost: 1600,
    currency: EXTRA_HOURS_CURRENCY,
    coordinatorDecision: COORDINATOR_DECISIONS.APPROVED,
    decidedBy: viewerId,
    decidedAt: new Date(),
    status: EXTRA_HOURS_STATUSES.PAID,
    settlementOption: 'pay_now',
    settlementStatus: SETTLEMENT_STATUSES.PAID,
  });

  await ExtraHoursPayment.create({
    request: paidReq._id,
    student: profile.user,
    studentProfile: profile._id,
    method: 'wallet',
    amount: 1600,
    currency: EXTRA_HOURS_CURRENCY,
    status: 'paid',
    transactionReference: `WLT-REV-${stamp}`,
    paidAt: new Date(),
  });

  await applyApprovedHoursAndCourses(paidReq, profile);

  // 2. Create a sample Unpaid Deferred request + deferred charge
  const defReq = await ExtraHoursRequest.create({
    student: profile.user,
    studentProfile: profile._id,
    advisor: advisor?._id || viewerId,
    term: term?._id || null,
    courses: [
      {
        code: 'DMET 501',
        name: 'Introduction to Media Engineering',
        creditHours: 2,
        isRepeated: false,
        pricePerHour: 800,
        subtotal: 1600,
      },
    ],
    totalHours: 2,
    totalCost: 1600,
    currency: EXTRA_HOURS_CURRENCY,
    coordinatorDecision: COORDINATOR_DECISIONS.APPROVED,
    decidedBy: viewerId,
    decidedAt: new Date(),
    status: EXTRA_HOURS_STATUSES.DEFERRED,
    settlementOption: 'next_installment',
    settlementStatus: SETTLEMENT_STATUSES.DEFERRED,
  });

  await ExtraHoursDeferredCharge.create({
    request: defReq._id,
    student: profile.user,
    studentProfile: profile._id,
    term: term?._id || null,
    installmentLabel: 'Next University Installment (Spring 2026/2027)',
    amountDue: 1600,
    currency: EXTRA_HOURS_CURRENCY,
    status: 'outstanding',
    deferredChargeReference: `DEF-REV-${stamp}`,
    confirmedAt: new Date(),
  });

  await applyApprovedHoursAndCourses(defReq, profile);

  return listReversibleFinancialRecords(viewer);
}
