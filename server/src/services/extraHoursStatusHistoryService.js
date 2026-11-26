import mongoose from 'mongoose';
import AcademicTerm from '../models/AcademicTerm.js';
import ExtraHoursDeferredCharge from '../models/ExtraHoursDeferredCharge.js';
import ExtraHoursPayment from '../models/ExtraHoursPayment.js';
import ExtraHoursRequest from '../models/ExtraHoursRequest.js';
import StudentProfile from '../models/StudentProfile.js';
import User from '../models/User.js';
import { EXTRA_HOURS_CURRENCY } from '../constants/extraHours.js';
import { ROLES } from '../constants/roles.js';
import { AppError } from '../utils/AppError.js';

/**
 * Req 95: An Advising Student, Advisor, or Coordinator views the status and decision history
 * of an extra-hours request.
 *
 * Rules:
 * - The history shows the Coordinator decision and whether the request is:
 *   Awaiting Payment Choice, Paid, Deferred to Next Installment, Failed, Cancelled or Refunded.
 * - Advising Student sees only their own requests.
 * - Advisor and Coordinator can view any advising student's requests (or filter by studentId).
 */

const formatPaymentEventLabel = (status) => {
  switch (String(status || '').toLowerCase()) {
    case 'paid':
      return 'Paid';
    case 'failed':
      return 'Failed';
    case 'cancelled':
      return 'Cancelled';
    case 'refunded':
      return 'Refunded';
    default:
      return 'Paid';
  }
};

const formatDecisionLabel = (decision) => {
  switch (String(decision || '').toLowerCase()) {
    case 'approved':
      return 'Approved';
    case 'rejected':
      return 'Rejected';
    default:
      return 'Pending';
  }
};

function deriveDisplaySettlementStatus(reqDoc, payments, deferredCharges) {
  const decision = String(reqDoc.coordinatorDecision || '').toLowerCase();
  if (reqDoc.status === 'Withdrawn') {
    return 'Withdrawn';
  }
  if (decision === 'rejected' || reqDoc.status === 'Rejected') {
    return 'Rejected';
  }
  if (decision === 'pending' || reqDoc.status === 'Pending Approval' || reqDoc.status === 'Pending') {
    return 'Pending Approval';
  }

  // Check if refunded
  if (
    reqDoc.status === 'Refunded' ||
    reqDoc.settlementStatus === 'refunded' ||
    payments.some((p) => p.status === 'refunded')
  ) {
    return 'Refunded';
  }

  // Check if deferred charge was cancelled
  if (
    reqDoc.status === 'Cancelled' ||
    reqDoc.settlementStatus === 'cancelled' ||
    deferredCharges.some((d) => d.status === 'cancelled')
  ) {
    return 'Cancelled';
  }

  // Check if paid
  if (
    reqDoc.status === 'Paid' ||
    reqDoc.settlementStatus === 'paid' ||
    payments.some((p) => p.status === 'paid')
  ) {
    return 'Paid';
  }

  // Check if deferred to next installment
  if (
    reqDoc.status === 'Deferred to Next Installment' ||
    reqDoc.settlementStatus === 'deferred' ||
    deferredCharges.some((d) => d.status === 'outstanding' || d.status === 'settled')
  ) {
    return 'Deferred to Next Installment';
  }

  // If still unsettled, check latest gateway attempt (Failed / Cancelled) or default to Awaiting Payment Choice
  if (payments.length > 0) {
    const latest = payments[0];
    if (latest.status === 'failed') return 'Failed';
    if (latest.status === 'cancelled') return 'Cancelled';
  }

  return 'Awaiting Payment Choice';
}

function buildDecisionAndStatusTimeline(reqDoc, payments, deferredCharges) {
  const events = [];

  // 1. Request submitted by Advisor
  events.push({
    stage: 'submitted',
    status: 'Pending Approval',
    title: 'Request Submitted by Advisor',
    actor: reqDoc.advisor?.fullName || 'Advisor',
    detail: reqDoc.advisorNote && !reqDoc.advisorNote.startsWith('SEED:') ? reqDoc.advisorNote : `Requested ${reqDoc.totalHours} extra credit hour(s).`,
    occurredAt: reqDoc.createdAt || reqDoc.decidedAt || new Date(),
  });

  // 2. Coordinator Decision
  const decision = String(reqDoc.coordinatorDecision || '').toLowerCase();
  if (decision === 'approved') {
    events.push({
      stage: 'coordinator_decision',
      coordinatorDecision: 'Approved',
      status: 'Awaiting Payment Choice',
      title: 'Coordinator Approved — Awaiting Payment Choice',
      actor: reqDoc.decidedBy?.fullName || 'Coordinator',
      detail: reqDoc.coordinatorNote || reqDoc.responseNote || 'Eligibility and itemized cost confirmed. Request is Awaiting Payment Choice.',
      occurredAt: reqDoc.decidedAt || reqDoc.updatedAt || reqDoc.createdAt,
    });
  } else if (decision === 'rejected') {
    events.push({
      stage: 'coordinator_decision',
      coordinatorDecision: 'Rejected',
      status: 'Rejected',
      title: 'Coordinator Rejected Request',
      actor: reqDoc.decidedBy?.fullName || 'Coordinator',
      detail: reqDoc.coordinatorNote || reqDoc.responseNote || 'Extra-hours request was rejected by the Coordinator.',
      occurredAt: reqDoc.decidedAt || reqDoc.updatedAt || reqDoc.createdAt,
    });
  } else if (reqDoc.status === 'Withdrawn') {
    events.push({
      stage: 'withdrawn',
      status: 'Withdrawn',
      title: 'Request Withdrawn by Advisor',
      actor: reqDoc.advisor?.fullName || 'Advisor',
      detail: 'Withdrawn before Coordinator decision.',
      occurredAt: reqDoc.withdrawnAt || reqDoc.updatedAt || reqDoc.createdAt,
    });
  }

  // 3. Payment attempts (Paid, Failed, Cancelled, Refunded) sorted oldest first
  const sortedPayments = [...payments].sort(
    (a, b) => new Date(a.paidAt || a.createdAt || 0) - new Date(b.paidAt || b.createdAt || 0),
  );
  for (const pay of sortedPayments) {
    const statusLabel = formatPaymentEventLabel(pay.status);
    const methodLabel =
      pay.method === 'wallet'
        ? 'Student Wallet'
        : pay.cardLast4
        ? `Third-Party Gateway (•••• ${pay.cardLast4})`
        : 'Third-Party Gateway';

    events.push({
      stage: 'settlement',
      status: statusLabel,
      title: `Payment ${statusLabel} (${methodLabel})`,
      actor: reqDoc.student?.fullName || 'Advising Student',
      detail: `Ref: ${pay.transactionReference} · ${reqDoc.currency || EXTRA_HOURS_CURRENCY} ${pay.amount}`,
      reference: pay.transactionReference,
      occurredAt: pay.paidAt || pay.createdAt,
    });
  }

  // 4. Deferred installment charges (Deferred to Next Installment or Cancelled)
  const sortedDeferred = [...deferredCharges].sort(
    (a, b) => new Date(a.confirmedAt || a.createdAt || 0) - new Date(b.confirmedAt || b.createdAt || 0),
  );
  for (const def of sortedDeferred) {
    const isCancelled = def.status === 'cancelled';
    const statusLabel = isCancelled ? 'Cancelled' : 'Deferred to Next Installment';
    events.push({
      stage: 'settlement',
      status: statusLabel,
      title: isCancelled
        ? 'Deferred Installment Charge Cancelled'
        : 'Deferred to Next Installment Confirmed',
      actor: reqDoc.student?.fullName || 'Advising Student',
      detail: `${def.installmentLabel} · Ref: ${def.deferredChargeReference} · ${reqDoc.currency || EXTRA_HOURS_CURRENCY} ${def.amountDue}`,
      reference: def.deferredChargeReference,
      occurredAt: def.confirmedAt || def.createdAt,
    });
  }

  for (const rev of reqDoc.reversalHistory || []) {
    const isRefund = rev.action === 'refund_paid_charge';
    events.push({
      stage: 'reversal',
      status: isRefund ? 'Refunded' : 'Cancelled',
      title: isRefund
        ? 'Paid Extra-Hours Charge Refunded to Wallet'
        : 'Unpaid Deferred Charge Removed from Next Installment',
      actor: rev.reversedByRole ? `${rev.reversedByRole}` : 'Coordinator / Administrator',
      detail: `${isRefund ? 'Credited to Student Wallet' : 'Removed without crediting Wallet'} · Ref: ${rev.reference} · Revoked ${rev.revokedHours} h (${(rev.revokedCourses || []).join(', ') || 'courses'})`,
      reference: rev.reference,
      occurredAt: rev.reversedAt,
    });
  }

  // If the request itself is marked Deferred or Paid or Refunded without a separate child doc (e.g. from seed),
  // ensure that state is represented in the timeline.
  if (
    sortedPayments.length === 0 &&
    sortedDeferred.length === 0 &&
    decision === 'approved' &&
    reqDoc.status &&
    reqDoc.status !== 'Awaiting Payment Choice'
  ) {
    events.push({
      stage: 'settlement',
      status: reqDoc.status,
      title: `Settlement Status: ${reqDoc.status}`,
      actor: reqDoc.student?.fullName || 'System',
      detail: `Request marked as ${reqDoc.status}.`,
      occurredAt: reqDoc.updatedAt || reqDoc.decidedAt,
    });
  }

  return events;
}

export async function listExtraHoursStatusHistory(viewer, query = {}) {
  const viewerId = viewer?._id || viewer?.id || viewer?.userId;
  const role = viewer?.role;

  if (!viewerId || !role) {
    throw new AppError('Authentication required.', 401);
  }
  if (mongoose.connection.readyState !== 1) {
    throw new AppError('Database is not connected.', 503);
  }

  const filter = {};

  if (role === ROLES.ADVISING_STUDENT) {
    if (!mongoose.isValidObjectId(viewerId)) {
      throw new AppError('Authenticated student ID is invalid.', 401);
    }
    filter.student = viewerId;
  } else if (role === ROLES.ADVISOR || role === ROLES.COORDINATOR) {
    if (query.studentId) {
      const trimmed = String(query.studentId).trim();
      if (mongoose.isValidObjectId(trimmed)) {
        filter.student = trimmed;
      } else {
        const profile = await StudentProfile.findOne({
          studentId: new RegExp(`^${trimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i'),
        })
          .select('user')
          .lean();
        if (!profile) {
          return [];
        }
        filter.student = profile.user;
      }
    }
  } else {
    throw new AppError('Forbidden: insufficient permissions.', 403);
  }

  if (query.requestId) {
    if (!mongoose.isValidObjectId(query.requestId)) {
      throw new AppError('Invalid extra-hours request ID.', 400);
    }
    filter._id = query.requestId;
  }

  const requests = await ExtraHoursRequest.find(filter)
    .populate({ path: 'student', select: 'fullName email', model: User })
    .populate({ path: 'studentProfile', select: 'studentId major currentSemester', model: StudentProfile })
    .populate({ path: 'advisor', select: 'fullName email', model: User })
    .populate({ path: 'decidedBy', select: 'fullName email', model: User })
    .populate({ path: 'term', select: 'academicYear season', model: AcademicTerm })
    .sort({ createdAt: -1, _id: -1 })
    .lean();

  if (requests.length === 0) return [];

  const requestIds = requests.map((r) => r._id);
  const [allPayments, allDeferred] = await Promise.all([
    ExtraHoursPayment.find({ request: { $in: requestIds } })
      .sort({ paidAt: -1, createdAt: -1, _id: -1 })
      .lean(),
    ExtraHoursDeferredCharge.find({ request: { $in: requestIds } })
      .sort({ confirmedAt: -1, createdAt: -1, _id: -1 })
      .lean(),
  ]);

  const paymentsByReq = new Map();
  for (const p of allPayments) {
    const key = String(p.request);
    if (!paymentsByReq.has(key)) paymentsByReq.set(key, []);
    paymentsByReq.get(key).push(p);
  }

  const deferredByReq = new Map();
  for (const d of allDeferred) {
    const key = String(d.request);
    if (!deferredByReq.has(key)) deferredByReq.set(key, []);
    deferredByReq.get(key).push(d);
  }

  return requests.map((reqDoc) => {
    const reqKey = String(reqDoc._id);
    const payments = paymentsByReq.get(reqKey) || [];
    const deferredCharges = deferredByReq.get(reqKey) || [];
    const currentStatus = deriveDisplaySettlementStatus(reqDoc, payments, deferredCharges);
    const timeline = buildDecisionAndStatusTimeline(reqDoc, payments, deferredCharges);

    return {
      id: reqKey,
      student: {
        id: reqDoc.student?._id ? String(reqDoc.student._id) : null,
        fullName: reqDoc.student?.fullName || 'Advising Student',
        email: reqDoc.student?.email || '',
        studentId: reqDoc.studentProfile?.studentId || '—',
        major: reqDoc.studentProfile?.major || '—',
      },
      advisor: {
        fullName: reqDoc.advisor?.fullName || 'Advisor',
        email: reqDoc.advisor?.email || '',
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
      coordinatorDecision: formatDecisionLabel(reqDoc.coordinatorDecision),
      coordinatorNote: reqDoc.coordinatorNote || reqDoc.responseNote || '',
      decidedBy: reqDoc.decidedBy?.fullName || null,
      decidedAt: reqDoc.decidedAt || null,
      currentStatus,
      settlementOption: reqDoc.settlementOption || null,
      submittedAt: reqDoc.createdAt || null,
      history: timeline,
    };
  });
}
