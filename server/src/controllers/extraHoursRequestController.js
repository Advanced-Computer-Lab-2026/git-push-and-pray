import { getApprovedRequestForStudent, listApprovedRequestsForStudent } from '../services/extraHoursRequestService.js';
import { success } from '../utils/apiResponse.js';

const currentUserId = (req) => req.user?._id || req.user?.id || req.user?.userId;

// Req 88: GET /api/extra-hours-requests/approved
export async function listMyApproved(req, res, next) {
  try {
    const requests = await listApprovedRequestsForStudent(currentUserId(req));
    return success(res, { requests }, 'Approved extra-hours requests retrieved');
  } catch (error) {
    return next(error);
  }
}

// Req 88: GET /api/extra-hours-requests/approved/:id
export async function getMyApproved(req, res, next) {
  try {
    const request = await getApprovedRequestForStudent(currentUserId(req), req.params.id);
    return success(res, { request }, 'Approved extra-hours request retrieved');
  } catch (error) {
    return next(error);
  }
}
