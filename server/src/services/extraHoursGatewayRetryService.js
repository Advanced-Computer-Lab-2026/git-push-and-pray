import crypto from 'node:crypto';
import mongoose from 'mongoose';
import {
  COORDINATOR_DECISIONS,
  EXTRA_HOURS_CURRENCY,
  EXTRA_HOURS_STATUSES,
  SETTLEMENT_STATUSES,
} from '../constants/extraHours.js';
import ExtraHoursPayment from '../models/ExtraHoursPayment.js';
import ExtraHoursRequest from '../models/ExtraHoursRequest.js';
import StudentProfile from '../models/StudentProfile.js';
import { AppError } from '../utils/AppError.js';
import { applyApprovedHoursAndCourses } from './extraHoursPaymentNowService.js';
import { presentApprovedRequest } from './extraHoursRequestService.js';
import { NOTIFICATION_EVENT_TYPES } from '../constants/notificationEvents.js';
import { dispatchStudentNotification } from './notificationService.js';

/**
 * Req 93: An Advising Student retries a failed or cancelled third-party gateway payment.
 *
 * Rules:
 * - Lists gateway payment attempts (including failed / cancelled attempts) for an approved request.
 * - Allows recording a failed or cancelled sandbox gateway attempt (when the student cancels or the sandbox declines),
 *   keeping the request unsettled so hours/courses are NOT applied.
 * - Allows retrying a failed or cancelled third-party gateway payment. When the retry succeeds,
 *   a new paid gateway payment record is created, the request becomes Paid, and approved hours & courses are activated.
 * - Card numbers, CVVs and gateway passwords are NEVER stored.
 */

const roundMoney = (value) => Math.round(Number(value || 0) * 100) / 100;

function generateGatewayReference(status) {
  const prefix = status === 'paid' ? 'GTW' : status === 'cancelled' ? 'GTW-CAN' : 'GTW-FAIL';
  const stamp = Date.now().toString(36).toUpperCase();
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `${prefix}-${stamp}-${rand}`;
}

function validateGatewayCardInput(gatewayDetails = {}, { allowPartialForCancelled = false } = {}) {
  const cardholderName = String(gatewayDetails.cardholderName ?? '').trim();
  const digits = String(gatewayDetails.cardNumber ?? '').replace(/\D/g, '');
  const expiry = String(gatewayDetails.expiry ?? '').trim();
  const cvv = String(gatewayDetails.cvv ?? '').trim();

  if (allowPartialForCancelled && !digits) {
    return { cardLast4: null };
  }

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

  return { cardLast4: digits.slice(-4) };
}

export function presentGatewayPayment(payment) {
  return {
    id: String(payment._id),
    requestId: String(payment.request),
    method: payment.method,
    amount: payment.amount,
    currency: payment.currency || EXTRA_HOURS_CURRENCY,
    status: payment.status,
    transactionReference: payment.transactionReference,
    cardLast4: payment.cardLast4 ?? null,
    paidAt: payment.paidAt ?? payment.createdAt ?? null,
  };
}

async function loadApprovedStudentRequest(userId, requestId) {
  if (!userId || !mongoose.isValidObjectId(userId)) {
    throw new AppError('Authenticated student ID is missing or invalid.', 401);
  }
  if (!mongoose.isValidObjectId(requestId)) {
    throw new AppError('Invalid extra-hours request ID.', 400);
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
  return request;
}

export async function listGatewayPaymentsForRequest(userId, requestId) {
  const request = await loadApprovedStudentRequest(userId, requestId);

  const payments = await ExtraHoursPayment.find({
    request: request._id,
    student: userId,
    method: 'gateway',
  })
    .sort({ createdAt: -1, _id: -1 })
    .lean();

  return payments.map(presentGatewayPayment);
}

/**
 * Records a failed or cancelled third-party sandbox gateway payment attempt so the student
 * can retry it. Does NOT activate hours or courses.
 */
export async function recordFailedOrCancelledGatewayAttempt(userId, requestId, payload = {}) {
  const request = await loadApprovedStudentRequest(userId, requestId);

  if (request.status !== EXTRA_HOURS_STATUSES.AWAITING_PAYMENT_CHOICE) {
    throw new AppError(
      `Cannot record a gateway attempt while the request status is "${request.status}".`,
      409,
    );
  }

  const outcome = String(payload.outcome ?? '').trim().toLowerCase();
  if (!['failed', 'cancelled'].includes(outcome)) {
    throw new AppError('Outcome must be "failed" or "cancelled".', 400);
  }

  const { cardLast4 } = validateGatewayCardInput(payload.gatewayDetails, {
    allowPartialForCancelled: true,
  });

  const presented = presentApprovedRequest(request.toObject());
  const amountDue = roundMoney(presented.totalCost);

  const attempt = await ExtraHoursPayment.create({
    request: request._id,
    student: userId,
    studentProfile: request.studentProfile,
    method: 'gateway',
    amount: amountDue,
    currency: request.currency || EXTRA_HOURS_CURRENCY,
    status: outcome,
    transactionReference: generateGatewayReference(outcome),
    cardLast4,
    paidAt: new Date(),
  });

  if (request.settlementOption !== 'pay_now') {
    request.settlementOption = 'pay_now';
    await request.save();
  }
  await dispatchStudentNotification({
    eventType: outcome === 'failed'
      ? NOTIFICATION_EVENT_TYPES.EXTRA_HOURS_PAYMENT_FAILED
      : NOTIFICATION_EVENT_TYPES.EXTRA_HOURS_PAYMENT_CANCELLED,
    recipientId: userId,
    resourceId: request._id,
  });

  return {
    request: presentApprovedRequest(request.toObject()),
    attempt: presentGatewayPayment(attempt),
  };
}

/**
 * Req 93: Retries a failed or cancelled third-party gateway payment.
 * Requires at least one failed or cancelled gateway payment on this request (or a specific paymentId).
 */
export async function retryGatewayPayment(userId, requestId, payload = {}) {
  const request = await loadApprovedStudentRequest(userId, requestId);

  if (request.status !== EXTRA_HOURS_STATUSES.AWAITING_PAYMENT_CHOICE) {
    throw new AppError(
      `Cannot retry gateway payment because the request status is already "${request.status}".`,
      409,
    );
  }

  const filter = {
    request: request._id,
    student: userId,
    method: 'gateway',
    status: { $in: ['failed', 'cancelled'] },
  };
  if (payload.paymentId) {
    if (!mongoose.isValidObjectId(payload.paymentId)) {
      throw new AppError('Invalid payment attempt ID.', 400);
    }
    filter._id = payload.paymentId;
  }

  const previousAttempt = await ExtraHoursPayment.findOne(filter).sort({ createdAt: -1, _id: -1 }).lean();
  if (!previousAttempt) {
    throw new AppError('No failed or cancelled third-party gateway payment found to retry.', 404);
  }

  const { cardLast4 } = validateGatewayCardInput(payload.gatewayDetails);
  const presented = presentApprovedRequest(request.toObject());
  const amountDue = roundMoney(presented.totalCost);

  const payment = await ExtraHoursPayment.create({
    request: request._id,
    student: userId,
    studentProfile: request.studentProfile,
    method: 'gateway',
    amount: amountDue,
    currency: request.currency || EXTRA_HOURS_CURRENCY,
    status: 'paid',
    transactionReference: generateGatewayReference('paid'),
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
    retriedFromPaymentId: String(previousAttempt._id),
    retriedFromStatus: previousAttempt.status,
    payment: presentGatewayPayment(payment),
    activation,
  };
}
