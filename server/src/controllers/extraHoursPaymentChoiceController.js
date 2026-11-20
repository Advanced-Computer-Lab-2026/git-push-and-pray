import { chooseExtraHoursPaymentOption } from '../services/extraHoursPaymentChoiceService.js';
import { success } from '../utils/apiResponse.js';

const currentUserId = (req) => req.user?._id || req.user?.id || req.user?.userId;

// Req 90: PATCH /api/extra-hours-requests/approved/:id/payment-choice
export async function selectPaymentChoice(req, res, next) {
  try {
    const request = await chooseExtraHoursPaymentOption(
      currentUserId(req),
      req.params.id,
      req.body?.settlementOption,
    );
    return success(res, { request }, 'Payment option selected');
  } catch (error) {
    return next(error);
  }
}
