import { success } from '../utils/apiResponse.js';
import { listMyExitExamRequests } from '../services/exitExamStudentService.js';

export async function listMine(req, res, next) {
  try {
    const userId = req.user?._id ?? req.user?.id ?? req.user?.userId;
    const data = await listMyExitExamRequests(userId);
    return success(res, data, 'Your exit-exam requests were retrieved successfully.');
  } catch (error) {
    return next(error);
  }
}
