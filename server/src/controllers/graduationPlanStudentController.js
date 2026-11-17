import { success } from '../utils/apiResponse.js';
import { getMyAcceptedGraduationPlan } from '../services/graduationPlanStudentService.js';

export async function getMyAccepted(req, res, next) {
  try {
    const userId = req.user?._id ?? req.user?.id ?? req.user?.userId;
    const data = await getMyAcceptedGraduationPlan(userId);
    return success(res, data, 'Accepted graduation plan retrieved successfully.');
  } catch (error) {
    return next(error);
  }
}
