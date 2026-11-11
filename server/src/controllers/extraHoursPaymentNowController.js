import { payApprovedExtraHoursNow } from '../services/extraHoursPaymentNowService.js';
import { success } from '../utils/apiResponse.js';

const currentUserId = (req) => req.user?._id || req.user?.id || req.user?.userId;

// Req 91: POST /api/extra-hours-requests/approved/:id/pay-now
export async function payExtraHoursNow(req, res, next) {
  try {
    const result = await payApprovedExtraHoursNow(currentUserId(req), req.params.id, req.body);
    return success(res, result, 'Approved extra-hours request paid and activated');
  } catch (error) {
    return next(error);
  }
}
