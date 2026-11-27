import ExtraHoursDeferredCharge from '../models/ExtraHoursDeferredCharge.js';
import ExtraHoursPayment from '../models/ExtraHoursPayment.js';
import { NOTIFICATION_EVENT_TYPES } from '../constants/notificationEvents.js';
import { safeDispatchNotification } from '../services/notificationService.js';
import {
  cancelUnpaidDeferredExtraHoursCharge,
  createSampleReversibleCharges,
  listReversibleFinancialRecords,
  refundPaidExtraHoursCharge,
  requestFinancialReversal,
} from '../services/extraHoursReversalService.js';
import { success } from '../utils/apiResponse.js';

// Req 117: the student is told when a paid charge is refunded or a deferred charge is cancelled.
async function notifyStudentOfReversal(result) {
  try {
    const isRefund = result.action === 'refund_paid_charge';
    const record = isRefund
      ? await ExtraHoursPayment.findById(result.payment.id).select('request student').lean()
      : await ExtraHoursDeferredCharge.findById(result.deferredCharge.id).select('request student').lean();
    if (!record) return;
    await safeDispatchNotification({
      eventType: isRefund
        ? NOTIFICATION_EVENT_TYPES.EXTRA_HOURS_REFUNDED
        : NOTIFICATION_EVENT_TYPES.EXTRA_HOURS_CANCELLED,
      recipientId: record.student,
      resourceId: record.request,
    });
  } catch (error) {
    console.error('[notifications] Could not look up the reversed charge:', error.message);
  }
}

// Req 102: Coordinator / Administrator refunds a paid extra-hours charge or cancels
// an unpaid deferred charge for an eligible cancelled request.
export async function getReversibleFinancialRecords(req, res, next) {
  try {
    const records = await listReversibleFinancialRecords(req.user);
    return success(res, { records }, 'Extra-hours financial records retrieved.');
  } catch (error) {
    return next(error);
  }
}

export async function submitReversalRequest(req, res, next) {
  try {
    const result = await requestFinancialReversal(req.user._id, req.params.id, req.body?.reason);
    return success(res, result, 'Financial reversal request submitted.', 201);
  } catch (error) {
    return next(error);
  }
}

export async function refundPaidCharge(req, res, next) {
  try {
    const result = await refundPaidExtraHoursCharge(req.user, req.params.id, req.body);
    await notifyStudentOfReversal(result);
    return success(
      res,
      result,
      'Paid extra-hours charge refunded to student wallet and extra hours/courses revoked.',
    );
  } catch (error) {
    return next(error);
  }
}

export async function cancelDeferredCharge(req, res, next) {
  try {
    const result = await cancelUnpaidDeferredExtraHoursCharge(req.user, req.params.id, req.body);
    await notifyStudentOfReversal(result);
    return success(
      res,
      result,
      'Unpaid deferred charge removed from next installment without crediting wallet and extra hours/courses revoked.',
    );
  } catch (error) {
    return next(error);
  }
}

export async function seedSampleReversibleCharges(req, res, next) {
  try {
    const records = await createSampleReversibleCharges(req.user);
    return success(
      res,
      { records },
      'Sample paid and unpaid deferred charges created.',
      201,
    );
  } catch (error) {
    return next(error);
  }
}
