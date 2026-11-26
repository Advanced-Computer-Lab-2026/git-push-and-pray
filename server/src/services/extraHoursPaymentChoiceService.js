import mongoose from 'mongoose';
import {
  COORDINATOR_DECISIONS,
  EXTRA_HOURS_STATUSES,
  SETTLEMENT_OPTIONS,
} from '../constants/extraHours.js';
import ExtraHoursRequest from '../models/ExtraHoursRequest.js';
import { AppError } from '../utils/AppError.js';
import { presentApprovedRequest } from './extraHoursRequestService.js';

/**
 * Req 90: An Advising Student chooses to pay an approved extra-hours request now
 * or add its amount to their next university installment.
 * The request remains Awaiting Payment Choice until one option is confirmed.
 *
 * Notice: Actual wallet/gateway payment (Req 91) or deferred installment activation (Req 92)
 * happens in Reqs 91 & 92. Req 90 records/confirms the student's settlement choice on an
 * approved request that has not yet been settled.
 */
export async function chooseExtraHoursPaymentOption(userId, requestId, settlementOption) {
  if (!userId || !mongoose.isValidObjectId(userId)) {
    throw new AppError('Authenticated student ID is missing or invalid.', 401);
  }
  if (!mongoose.isValidObjectId(requestId)) {
    throw new AppError('Invalid extra-hours request ID.', 400);
  }
  if (!SETTLEMENT_OPTIONS.includes(settlementOption)) {
    throw new AppError(
      `Invalid payment option. Choose one of: ${SETTLEMENT_OPTIONS.join(', ')}.`,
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
      `Cannot choose a payment option while the request status is "${request.status}".`,
      409,
    );
  }

  request.settlementOption = settlementOption;
  await request.save();

  return presentApprovedRequest(request.toObject());
}
