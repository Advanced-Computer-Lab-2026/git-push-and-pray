import crypto from 'node:crypto';
import mongoose from 'mongoose';
import AcademicTerm from '../models/AcademicTerm.js';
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
import { computeScheduleSelectedHours } from '../utils/creditHours.js';
import { COORDINATOR_REQUEST_EVENTS, notifyCoordinatorsOfRequest } from './coordinatorNotificationService.js';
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

const reversalStatusForSettlement = {
  [EXTRA_HOURS_STATUSES.PAID]: 'payment',
  [EXTRA_HOURS_STATUSES.DEFERRED]: 'deferred_charge',
};

const hasCancellation = (request) =>
  request?.reversalRequest?.status === 'Pending' || request?.status === EXTRA_HOURS_STATUSES.CANCELLED;

export async function requestFinancialReversal(studentId, requestId, requestedReason) {
  if (!mongoose.isValidObjectId(requestId)) throw new AppError('Invalid extra-hours request ID.', 400);
  const reason = typeof requestedReason === 'string' ? requestedReason.trim() : '';
  if (!reason || reason.length > 500) throw new AppError('Enter a reason of up to 500 characters.', 400);

  const filter = { _id: requestId, student: studentId };
  const request = await ExtraHoursRequest.findOne(filter).lean();
  if (!request) throw new AppError('Extra-hours request not found.', 404);
  const recordType = reversalStatusForSettlement[request.status];
  if (!recordType) throw new AppError('Only a paid or unpaid deferred charge can be submitted for reversal.', 409);

  const charge = recordType === 'payment'
    ? await ExtraHoursPayment.exists({ request: requestId, student: studentId, status: 'paid' })
    : await ExtraHoursDeferredCharge.exists({ request: requestId, student: studentId, status: 'outstanding' });
  if (!charge) throw new AppError('No eligible charge was found for this request.', 409);

  const reversalRequest = { status: 'Pending', reason, submittedAt: new Date() };
  const updated = await ExtraHoursRequest.findOneAndUpdate(
    { ...filter, status: request.status, reversalRequest: null },
    { $set: { reversalRequest } },
    { new: true, runValidators: true },
  ).lean();
  if (!updated) throw new AppError('A reversal request already exists or the charge status has changed.', 409);

  let notificationWarning = null;
  try {
    await notifyCoordinatorsOfRequest({
      eventType: COORDINATOR_REQUEST_EVENTS.FINANCIAL_REVERSAL_SUBMITTED,
      title: 'Financial reversal requested',
      requestType: 'Financial reversal request',
      requestId,
      studentProfileId: updated.studentProfile,
      advisorId: updated.advisor || updated.requestingAdvisor,
      link: '/extra-hours-hub?tab=reversals&requestId=' + encodeURIComponent(String(requestId)),
    });
  } catch (error) {
    console.error('[Req 120] Could not notify Coordinators about a financial reversal:', error.message);
    notificationWarning = 'Your request was queued, but Coordinator notifications could not be sent.';
  }
  return { reversalRequest: updated.reversalRequest, notificationWarning };
}

async function revokeApprovedHoursAndScheduleAdditions(requestDoc, session) {
  const rawCourses = requestDoc.courses?.length ? requestDoc.courses : requestDoc.requestedCourses || [];
  const revokedHours = Number(requestDoc.totalHours ?? requestDoc.totalRequestedHours ?? 0);
  const minBaseline = Number(requestDoc.standardAllowance) || CREDIT_LIMITS.max;
  const profile = await StudentProfile.findByIdAndUpdate(
    requestDoc.studentProfile,
    [{ $set: { approvedCreditHourLimit: { $max: [
      minBaseline,
      { $subtract: [{ $ifNull: ['$approvedCreditHourLimit', minBaseline] }, revokedHours] },
    ] } } }],
    { session, new: true },
  ).lean();

  const term = requestDoc.term;
  const revokedCourses = new Set();
  if (term) {
    const owner = String(requestDoc._id);
    const draft = await Schedule.findOne({ student: requestDoc.studentProfile, term, status: /^draft$/i })
      .session(session).lean();
    const mandatory = new Set((draft?.mandatoryCourses || []).map(String));
    const removable = (entry) => String(entry.extraHoursRequest) === owner &&
      !entry.isMandatory && !mandatory.has(String(entry.course)) && !entry.assignedSlots?.length;
    const removed = (draft?.entries || []).filter(removable);
    if (removed.length) {
      const entries = draft.entries.filter((entry) => !removable(entry));
      const selectedCreditHours = await computeScheduleSelectedHours({ ...draft, entries }, profile);
      const result = await Schedule.updateOne(
        { _id: draft._id, status: /^draft$/i, __v: draft.__v === undefined ? { $exists: false } : draft.__v },
        { $set: { entries, selectedCreditHours }, $inc: { __v: 1 } },
        { session },
      );
      if (!result.modifiedCount) throw new AppError('The draft schedule changed. Refresh and try the reversal again.', 409);
      const courseIds = new Set(removed.map((entry) => String(entry.course)));
      for (const course of rawCourses) {
        const code = course.code || course.courseCode;
        if (code && courseIds.has(String(course.course))) revokedCourses.add(code);
      }
    }

    const pendingCourse = { extraHoursRequest: requestDoc._id, slots: { $size: 0 } };
    const previousCopy = await StudentSchedule.findOneAndUpdate(
      { studentProfile: requestDoc.studentProfile, termId: term, status: /^draft$/i, courses: { $elemMatch: pendingCourse } },
      { $pull: { courses: pendingCourse } },
      { session },
    ).lean();
    for (const course of previousCopy?.courses || []) {
      if (String(course.extraHoursRequest) === owner && !course.slots?.length) revokedCourses.add(course.courseCode);
    }
  }

  return {
    revokedHours,
    revokedCourses: [...revokedCourses],
    approvedCreditHourLimitAfter: profile?.approvedCreditHourLimit ?? minBaseline,
  };
}

async function withReversalTransaction(work) {
  const session = await mongoose.startSession();
  try {
    return await session.withTransaction(() => work(session));
  } catch (error) {
    if (error.code === 20 && /transaction numbers/i.test(error.message)) {
      throw new AppError('Financial reversals are unavailable until the database supports transactions.', 503);
    }
    throw error;
  } finally {
    await session.endSession();
  }
}

export async function listReversibleFinancialRecords(viewer) {
  ensureStaffViewer(viewer);

  const [payments, deferredCharges] = await Promise.all([
    ExtraHoursPayment.find({})
      .populate({
        path: 'request',
        select: 'courses totalHours status settlementStatus reversalRequest reversalHistory',
        model: ExtraHoursRequest,
      })
      .populate({ path: 'student', select: 'fullName email', model: User })
      .populate({ path: 'studentProfile', select: 'studentId major approvedCreditHourLimit', model: StudentProfile })
      .sort({ paidAt: -1, createdAt: -1, _id: -1 })
      .lean(),
    ExtraHoursDeferredCharge.find({})
      .populate({
        path: 'request',
        select: 'courses totalHours status settlementStatus reversalRequest reversalHistory',
        model: ExtraHoursRequest,
      })
      .populate({ path: 'student', select: 'fullName email', model: User })
      .populate({ path: 'studentProfile', select: 'studentId major approvedCreditHourLimit', model: StudentProfile })
      .sort({ confirmedAt: -1, createdAt: -1, _id: -1 })
      .lean(),
  ]);

  const paymentItems = payments.map((p) => {
    const isRefunded = p.status === 'refunded' || p.request?.status === EXTRA_HOURS_STATUSES.REFUNDED;
    const isPaid = p.status === 'paid' && !isRefunded;
    const canRefund = isPaid && hasCancellation(p.request);
    let ineligibleReason = null;
    if (!isPaid) {
      ineligibleReason = isRefunded
        ? 'Paid charge has already been refunded to the student wallet and cannot be refunded twice.'
        : `Payment status is "${p.status}" — only a paid charge can be refunded.`;
    } else if (!canRefund) {
      ineligibleReason = 'No reversal request is pending.';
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
      canRefund,
      canCancelDeferred: false,
      ineligibleReason,
      reversalRequest: p.request?.reversalRequest || null,
      reversalHistory: p.request?.reversalHistory || [],
    };
  });

  const deferredItems = deferredCharges.map((d) => {
    const isOutstanding = d.status === 'outstanding';
    const isCancelled = d.status === 'cancelled';
    const canCancelDeferred = isOutstanding && hasCancellation(d.request);
    let ineligibleReason = null;
    if (!isOutstanding) {
      ineligibleReason = isCancelled
        ? 'Unpaid deferred charge has already been cancelled and removed from the next installment.'
        : 'Deferred charge is already settled — only an unpaid deferred charge can be cancelled.';
    } else if (!canCancelDeferred) {
      ineligibleReason = 'No reversal request is pending.';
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
      canCancelDeferred,
      ineligibleReason,
      reversalRequest: d.request?.reversalRequest || null,
      reversalHistory: d.request?.reversalHistory || [],
    };
  });

  return [...paymentItems, ...deferredItems].sort((a, b) => {
    const pendingFirst = Number(b.canRefund || b.canCancelDeferred) - Number(a.canRefund || a.canCancelDeferred);
    return pendingFirst || new Date(b.relevantDate || 0) - new Date(a.relevantDate || 0);
  });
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
  if (!hasCancellation(requestDoc)) throw new AppError('A cancellation or pending reversal request is required.', 409);

  return withReversalTransaction(async (session) => {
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
      { session, new: true },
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
      { session, new: true, upsert: true, setDefaultsOnInsert: true },
    ).lean();

    const resultingBalance = roundMoney(updatedWallet.balance);

    const [walletTx] = await WalletTransaction.create([{
      wallet: updatedWallet._id,
      student: payment.student,
      type: 'refund_credit',
      amount: refundAmount,
      currency: payment.currency || EXTRA_HOURS_CURRENCY,
      relatedRequest: String(requestDoc._id),
      relatedPayment: payment.transactionReference,
      resultingBalance,
    }], { session });

    // Revoke extra hours and unapplied schedule course additions
    const revocation = await revokeApprovedHoursAndScheduleAdditions(requestDoc, session);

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
          ...(requestDoc.reversalRequest?.status === 'Pending' ? {
            'reversalRequest.status': 'Completed',
            'reversalRequest.completedAt': now,
          } : {}),
        },
        $push: { reversalHistory: reversalEntry },
      },
      { session },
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
  });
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
  if (!hasCancellation(requestDoc)) throw new AppError('A cancellation or pending reversal request is required.', 409);

  return withReversalTransaction(async (session) => {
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
      { session, new: true },
    ).lean();

    if (!updatedDeferred) {
      throw new AppError(
        'This unpaid deferred charge has already been cancelled and removed from the next installment.',
        409,
      );
    }

    // Rule: An unpaid deferred charge is removed from the next installment WITHOUT crediting the wallet.
    // Revoke extra hours and unapplied schedule course additions
    const revocation = await revokeApprovedHoursAndScheduleAdditions(requestDoc, session);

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
          ...(requestDoc.reversalRequest?.status === 'Pending' ? {
            'reversalRequest.status': 'Completed',
            'reversalRequest.completedAt': now,
          } : {}),
        },
        $push: { reversalHistory: reversalEntry },
      },
      { session },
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
  });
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
