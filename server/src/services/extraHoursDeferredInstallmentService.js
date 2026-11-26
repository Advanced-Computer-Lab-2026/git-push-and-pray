import crypto from 'node:crypto';
import mongoose from 'mongoose';
import {
  COORDINATOR_DECISIONS,
  EXTRA_HOURS_CURRENCY,
  EXTRA_HOURS_STATUSES,
  SETTLEMENT_STATUSES,
} from '../constants/extraHours.js';
import ExtraHoursDeferredCharge from '../models/ExtraHoursDeferredCharge.js';
import ExtraHoursRequest from '../models/ExtraHoursRequest.js';
import StudentProfile from '../models/StudentProfile.js';
import { AppError } from '../utils/AppError.js';
import { applyApprovedHoursAndCourses } from './extraHoursPaymentNowService.js';
import { presentApprovedRequest } from './extraHoursRequestService.js';
import { NOTIFICATION_EVENT_TYPES } from '../constants/notificationEvents.js';
import { dispatchStudentNotification } from './notificationService.js';

/**
 * Req 92: An Advising Student confirms that the approved extra-hours amount will be added
 * to their next university installment.
 *
 * Rules:
 * - Confirmation creates an outstanding deferred charge linked to the next installment.
 * - Immediately activates the approved hours and courses.
 * - The amount must NOT also be charged to the wallet or gateway.
 */

const roundMoney = (value) => Math.round(Number(value || 0) * 100) / 100;

function generateDeferredChargeReference() {
  const stamp = Date.now().toString(36).toUpperCase();
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `DEF-${stamp}-${rand}`;
}

function buildInstallmentLabel(term) {
  if (term && typeof term === 'object' && term.academicYear) {
    return `Next University Installment (${term.season} ${term.academicYear})`;
  }
  return 'Next University Installment';
}

export async function confirmExtraHoursNextInstallment(userId, requestId, payload = {}) {
  if (!userId || !mongoose.isValidObjectId(userId)) {
    throw new AppError('Authenticated student ID is missing or invalid.', 401);
  }
  if (!mongoose.isValidObjectId(requestId)) {
    throw new AppError('Invalid extra-hours request ID.', 400);
  }
  if (payload.confirmed !== true) {
    throw new AppError(
      'You must explicitly confirm adding the approved amount to your next university installment.',
      400,
    );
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
      `This extra-hours request cannot be deferred because its status is "${request.status}".`,
      409,
    );
  }

  const presented = presentApprovedRequest(request.toObject());
  const amountDue = roundMoney(presented.totalCost);
  if (amountDue <= 0) {
    throw new AppError('Approved request amount must be greater than zero.', 400);
  }

  const deferredChargeReference = generateDeferredChargeReference();
  const installmentLabel = buildInstallmentLabel(request.term);

  // Create an outstanding deferred charge linked to the next installment (does NOT touch Wallet or ExtraHoursPayment).
  const deferredCharge = await ExtraHoursDeferredCharge.create({
    request: request._id,
    student: userId,
    studentProfile: request.studentProfile,
    term: request.term?._id ?? request.term ?? null,
    installmentLabel,
    amountDue,
    currency: request.currency || EXTRA_HOURS_CURRENCY,
    status: 'outstanding',
    deferredChargeReference,
    confirmedAt: new Date(),
  });

  request.settlementOption = 'next_installment';
  request.settlementStatus = SETTLEMENT_STATUSES.DEFERRED;
  request.status = EXTRA_HOURS_STATUSES.DEFERRED;
  await request.save();

  const profile = await StudentProfile.findById(request.studentProfile).lean();
  const activation = await applyApprovedHoursAndCourses(request, profile);
  await dispatchStudentNotification({
    eventType: NOTIFICATION_EVENT_TYPES.EXTRA_HOURS_DEFERRED,
    recipientId: userId,
    resourceId: request._id,
  });

  return {
    request: presentApprovedRequest(request.toObject()),
    deferredCharge: {
      id: String(deferredCharge._id),
      installmentLabel: deferredCharge.installmentLabel,
      amountDue: deferredCharge.amountDue,
      currency: deferredCharge.currency,
      status: deferredCharge.status,
      deferredChargeReference: deferredCharge.deferredChargeReference,
      confirmedAt: deferredCharge.confirmedAt,
    },
    activation,
  };
}
