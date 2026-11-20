import { listExtraHoursStatusHistory } from '../services/extraHoursStatusHistoryService.js';
import { success } from '../utils/apiResponse.js';

// Req 95: GET /api/extra-hours-requests/status-history
export async function getExtraHoursStatusHistory(req, res, next) {
  try {
    const requests = await listExtraHoursStatusHistory(req.user, req.query);
    return success(
      res,
      { requests },
      'Extra-hours request status and decision history retrieved',
    );
  } catch (error) {
    return next(error);
  }
}
