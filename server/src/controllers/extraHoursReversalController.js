import {
  cancelUnpaidDeferredExtraHoursCharge,
  createSampleReversibleCharges,
  listReversibleFinancialRecords,
  refundPaidExtraHoursCharge,
} from '../services/extraHoursReversalService.js';
import { success } from '../utils/apiResponse.js';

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

export async function refundPaidCharge(req, res, next) {
  try {
    const result = await refundPaidExtraHoursCharge(req.user, req.params.id, req.body);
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
