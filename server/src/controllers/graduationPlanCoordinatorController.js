import { success } from '../utils/apiResponse.js';
import {
  acceptGraduationPlan,
  rejectGraduationPlan,
  searchSubmittedGraduationPlans,
} from '../services/graduationPlanCoordinatorService.js';

export async function searchSubmitted(req, res, next) {
  try {
    const data = await searchSubmittedGraduationPlans(req.query);
    return success(res, data, 'Submitted graduation plans retrieved successfully.');
  } catch (error) {
    return next(error);
  }
}

export async function accept(req, res, next) {
  try {
    const coordinatorId = String(req.user?._id ?? req.user?.id ?? '');
    const data = await acceptGraduationPlan(req.params.id, coordinatorId, req.body);
    return success(res, data, 'Graduation plan accepted.');
  } catch (error) {
    return next(error);
  }
}

export async function reject(req, res, next) {
  try {
    const coordinatorId = String(req.user?._id ?? req.user?.id ?? '');
    const data = await rejectGraduationPlan(req.params.id, coordinatorId, req.body);
    return success(res, data, 'Graduation plan rejected and returned to the Advisor as a draft.');
  } catch (error) {
    return next(error);
  }
}
