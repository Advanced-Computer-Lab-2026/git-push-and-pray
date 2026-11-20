import { listExtraHoursFinancialHistoryForStudent } from '../services/extraHoursFinancialHistoryService.js';
import { success } from '../utils/apiResponse.js';

const currentUserId = (req) => req.user?._id || req.user?.id || req.user?.userId;

// Req 97: GET /api/extra-hours-requests/financial-history
export async function listMyExtraHoursFinancialHistory(req, res, next) {
  try {
    const records = await listExtraHoursFinancialHistoryForStudent(currentUserId(req));
    return success(
      res,
      { records },
      'Extra-hours payment and deferred-charge history retrieved',
    );
  } catch (error) {
    return next(error);
  }
}
