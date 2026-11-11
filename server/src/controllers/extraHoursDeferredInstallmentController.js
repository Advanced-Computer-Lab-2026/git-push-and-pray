import { confirmExtraHoursNextInstallment } from '../services/extraHoursDeferredInstallmentService.js';
import { success } from '../utils/apiResponse.js';

const currentUserId = (req) => req.user?._id || req.user?.id || req.user?.userId;

// Req 92: POST /api/extra-hours-requests/approved/:id/confirm-installment
export async function confirmNextInstallment(req, res, next) {
  try {
    const result = await confirmExtraHoursNextInstallment(
      currentUserId(req),
      req.params.id,
      req.body,
    );
    return success(
      res,
      result,
      'Approved extra-hours amount added to next university installment and activated',
    );
  } catch (error) {
    return next(error);
  }
}
