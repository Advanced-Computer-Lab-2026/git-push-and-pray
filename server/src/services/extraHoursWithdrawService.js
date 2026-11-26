import mongoose from 'mongoose';
import AcademicTerm from '../models/AcademicTerm.js';
import ExtraHoursDeferredCharge from '../models/ExtraHoursDeferredCharge.js';
import ExtraHoursPayment from '../models/ExtraHoursPayment.js';
import ExtraHoursRequest from '../models/ExtraHoursRequest.js';
import StudentProfile from '../models/StudentProfile.js';
import User from '../models/User.js';
import {
  COORDINATOR_DECISIONS,
  EXTRA_HOURS_CURRENCY,
  EXTRA_HOURS_STATUSES,
  SETTLEMENT_STATUSES,
} from '../constants/extraHours.js';
import { AppError } from '../utils/AppError.js';

/**
 * Req 96: Advisor withdraws an extra-hours request before Coordinator approval.
 *
 * Rules:
 * - An approved, rejected, paid or deferred request cannot be withdrawn.
 * - Approved requests use the cancellation or refund flow.
 */

function evaluateWithdrawalEligibility(reqDoc, hasPaidPayment, hasActiveDeferred) {
  const decision = String(reqDoc.coordinatorDecision || '').toLowerCase();
  const settlementStatus = String(reqDoc.settlementStatus || '').toLowerCase();

  if (reqDoc.status === EXTRA_HOURS_STATUSES.WITHDRAWN) {
    return {
      canWithdraw: false,
      reason: 'This extra-hours request has already been withdrawn.',
    };
  }

  if (
    reqDoc.status === EXTRA_HOURS_STATUSES.PAID ||
    settlementStatus === SETTLEMENT_STATUSES.PAID ||
    settlementStatus === 'settled' ||
    hasPaidPayment
  ) {
    return {
      canWithdraw: false,
      reason:
        'A paid extra-hours request cannot be withdrawn. Approved requests use the cancellation or refund flow.',
    };
  }

  if (
    reqDoc.status === EXTRA_HOURS_STATUSES.DEFERRED ||
    settlementStatus === SETTLEMENT_STATUSES.DEFERRED ||
    hasActiveDeferred
  ) {
    return {
      canWithdraw: false,
      reason:
        'A deferred extra-hours request cannot be withdrawn. Approved requests use the cancellation or refund flow.',
    };
  }

  if (
    decision === COORDINATOR_DECISIONS.REJECTED ||
    reqDoc.status === EXTRA_HOURS_STATUSES.REJECTED
  ) {
    return {
      canWithdraw: false,
      reason: 'A rejected extra-hours request cannot be withdrawn.',
    };
  }

  if (
    decision === COORDINATOR_DECISIONS.APPROVED ||
    reqDoc.status === EXTRA_HOURS_STATUSES.AWAITING_PAYMENT_CHOICE ||
    reqDoc.status === EXTRA_HOURS_STATUSES.REFUNDED ||
    reqDoc.status === EXTRA_HOURS_STATUSES.CANCELLED ||
    settlementStatus === SETTLEMENT_STATUSES.REFUNDED ||
    settlementStatus === 'cancelled'
  ) {
    return {
      canWithdraw: false,
      reason:
        'An approved extra-hours request cannot be withdrawn. Approved requests use the cancellation or refund flow.',
    };
  }

  if (
    decision === COORDINATOR_DECISIONS.PENDING &&
    (reqDoc.status === EXTRA_HOURS_STATUSES.PENDING_APPROVAL || reqDoc.status === 'Pending')
  ) {
    return {
      canWithdraw: true,
      reason: null,
    };
  }

  return {
    canWithdraw: false,
    reason:
      'An approved, rejected, paid or deferred request cannot be withdrawn. Approved requests use the cancellation or refund flow.',
  };
}

function presentAdvisorRequest(reqDoc, hasPaidPayment = false, hasActiveDeferred = false) {
  const { canWithdraw, reason } = evaluateWithdrawalEligibility(
    reqDoc,
    hasPaidPayment,
    hasActiveDeferred,
  );

  return {
    id: String(reqDoc._id),
    student: {
      id: reqDoc.student?._id ? String(reqDoc.student._id) : String(reqDoc.student || ''),
      fullName: reqDoc.student?.fullName || 'Advising Student',
      email: reqDoc.student?.email || '',
      studentId: reqDoc.studentProfile?.studentId || '—',
      major: reqDoc.studentProfile?.major || '—',
    },
    advisor: {
      id: reqDoc.advisor?._id ? String(reqDoc.advisor._id) : String(reqDoc.advisor || ''),
      fullName: reqDoc.advisor?.fullName || 'Advisor',
    },
    termLabel: reqDoc.term?.academicYear
      ? `${reqDoc.term.season} ${reqDoc.term.academicYear}`
      : null,
    courses: (reqDoc.courses?.length ? reqDoc.courses : reqDoc.requestedCourses || []).map((c) => ({
      code: c.code || c.courseCode,
      name: c.name || c.courseTitle,
      creditHours: c.creditHours,
      subtotal: c.subtotal,
    })),
    totalHours: reqDoc.totalHours ?? reqDoc.totalRequestedHours,
    totalCost: reqDoc.totalCost,
    currency: reqDoc.currency || EXTRA_HOURS_CURRENCY,
    coordinatorDecision: String(reqDoc.coordinatorDecision || 'pending').toLowerCase(),
    status: reqDoc.status,
    settlementOption: reqDoc.settlementOption || null,
    settlementStatus: reqDoc.settlementStatus || SETTLEMENT_STATUSES.UNSETTLED,
    submittedAt: reqDoc.createdAt || null,
    withdrawnAt: reqDoc.withdrawnAt || null,
    canWithdraw,
    cannotWithdrawReason: reason,
  };
}

export async function listAdvisorExtraHoursRequests(advisorUserId) {
  if (!advisorUserId || !mongoose.isValidObjectId(advisorUserId)) {
    throw new AppError('Authenticated advisor ID is invalid.', 401);
  }
  if (mongoose.connection.readyState !== 1) {
    throw new AppError('Database is not connected.', 503);
  }

  const requests = await ExtraHoursRequest.find({})
    .populate({ path: 'student', select: 'fullName email', model: User })
    .populate({ path: 'studentProfile', select: 'studentId major', model: StudentProfile })
    .populate({ path: 'advisor', select: 'fullName email', model: User })
    .populate({ path: 'term', select: 'academicYear season', model: AcademicTerm })
    .sort({ createdAt: -1, _id: -1 })
    .lean();

  if (requests.length === 0) return [];

  const requestIds = requests.map((r) => r._id);
  const [paidPayments, activeDeferred] = await Promise.all([
    ExtraHoursPayment.find({ request: { $in: requestIds }, status: 'paid' })
      .select('request')
      .lean(),
    ExtraHoursDeferredCharge.find({
      request: { $in: requestIds },
      status: { $in: ['outstanding', 'settled'] },
    })
      .select('request')
      .lean(),
  ]);

  const paidReqSet = new Set(paidPayments.map((p) => String(p.request)));
  const deferredReqSet = new Set(activeDeferred.map((d) => String(d.request)));

  return requests.map((reqDoc) =>
    presentAdvisorRequest(
      reqDoc,
      paidReqSet.has(String(reqDoc._id)),
      deferredReqSet.has(String(reqDoc._id)),
    ),
  );
}

export async function withdrawExtraHoursRequest(advisorUserId, requestId) {
  if (!advisorUserId || !mongoose.isValidObjectId(advisorUserId)) {
    throw new AppError('Authenticated advisor ID is invalid.', 401);
  }
  if (!requestId || !mongoose.isValidObjectId(requestId)) {
    throw new AppError('Invalid extra-hours request ID.', 400);
  }
  if (mongoose.connection.readyState !== 1) {
    throw new AppError('Database is not connected.', 503);
  }

  const reqDoc = await ExtraHoursRequest.findById(requestId)
    .populate({ path: 'student', select: 'fullName email', model: User })
    .populate({ path: 'studentProfile', select: 'studentId major', model: StudentProfile })
    .populate({ path: 'advisor', select: 'fullName email', model: User })
    .populate({ path: 'term', select: 'academicYear season', model: AcademicTerm })
    .lean();

  if (!reqDoc) {
    throw new AppError('Extra-hours request not found.', 404);
  }

  const [paidPayment, activeDeferred] = await Promise.all([
    ExtraHoursPayment.findOne({ request: reqDoc._id, status: 'paid' }).lean(),
    ExtraHoursDeferredCharge.findOne({
      request: reqDoc._id,
      status: { $in: ['outstanding', 'settled'] },
    }).lean(),
  ]);

  const { canWithdraw, reason } = evaluateWithdrawalEligibility(
    reqDoc,
    Boolean(paidPayment),
    Boolean(activeDeferred),
  );

  if (!canWithdraw) {
    throw new AppError(reason, 409);
  }

  const now = new Date();
  const updated = await ExtraHoursRequest.findOneAndUpdate(
    {
      _id: reqDoc._id,
      coordinatorDecision: { $in: [COORDINATOR_DECISIONS.PENDING, 'Pending', 'pending'] },
      status: { $in: [EXTRA_HOURS_STATUSES.PENDING_APPROVAL, 'Pending Approval', 'Pending'] },
    },
    {
      $set: {
        status: EXTRA_HOURS_STATUSES.WITHDRAWN,
        withdrawnBy: advisorUserId,
        withdrawnAt: now,
      },
    },
    { new: true },
  )
    .populate({ path: 'student', select: 'fullName email', model: User })
    .populate({ path: 'studentProfile', select: 'studentId major', model: StudentProfile })
    .populate({ path: 'advisor', select: 'fullName email', model: User })
    .populate({ path: 'term', select: 'academicYear season', model: AcademicTerm })
    .lean();

  if (!updated) {
    throw new AppError(
      'An approved, rejected, paid or deferred request cannot be withdrawn. Approved requests use the cancellation or refund flow.',
      409,
    );
  }

  // If the student has no remaining pending/awaiting extra-hours requests, clear the 'Extra Hours' pending block on their profile.
  const studentProfileId = reqDoc.studentProfile?._id || reqDoc.studentProfile;
  if (studentProfileId) {
    const remainingPending = await ExtraHoursRequest.countDocuments({
      studentProfile: studentProfileId,
      status: { $in: [EXTRA_HOURS_STATUSES.PENDING_APPROVAL, EXTRA_HOURS_STATUSES.AWAITING_PAYMENT_CHOICE] },
    });
    if (remainingPending === 0) {
      await StudentProfile.updateOne(
        { _id: studentProfileId },
        { $pull: { pendingRequestTypes: 'Extra Hours' } },
      );
    }
  }

  return presentAdvisorRequest(updated, false, false);
}

export async function createSamplePendingExtraHoursRequest(advisorUserId) {
  if (!advisorUserId || !mongoose.isValidObjectId(advisorUserId)) {
    throw new AppError('Authenticated advisor ID is invalid.', 401);
  }

  const profile = await StudentProfile.findOne({}).sort({ studentId: 1 }).lean();
  if (!profile) {
    throw new AppError('No student profile found to create a pending extra-hours request.', 404);
  }
  const term = await AcademicTerm.findOne({}).sort({ createdAt: -1 }).lean();

  const created = await ExtraHoursRequest.create({
    student: profile.user,
    studentProfile: profile._id,
    advisor: advisorUserId,
    term: term?._id || null,
    courses: [
      {
        code: 'CSEN 704',
        name: 'Advanced Computer Lab',
        creditHours: 2,
        isRepeated: false,
        pricePerHour: 800,
        subtotal: 1600,
      },
    ],
    totalHours: 2,
    totalCost: 1600,
    currency: EXTRA_HOURS_CURRENCY,
    advisorNote: 'Requested 2 extra credit hours for graduation plan alignment.',
    coordinatorDecision: COORDINATOR_DECISIONS.PENDING,
    status: EXTRA_HOURS_STATUSES.PENDING_APPROVAL,
    settlementOption: null,
    settlementStatus: SETTLEMENT_STATUSES.UNSETTLED,
  });

  const populated = await ExtraHoursRequest.findById(created._id)
    .populate({ path: 'student', select: 'fullName email', model: User })
    .populate({ path: 'studentProfile', select: 'studentId major', model: StudentProfile })
    .populate({ path: 'advisor', select: 'fullName email', model: User })
    .populate({ path: 'term', select: 'academicYear season', model: AcademicTerm })
    .lean();

  return presentAdvisorRequest(populated, false, false);
}
