import { updateAdvisorSchedule, submitAdvisorSchedule } from '../services/advisingService.js';
import { success } from '../utils/apiResponse.js';

export async function update(req, res, next) {
  try {
    const schedule = await updateAdvisorSchedule(req.params.id, req.body);
    return success(res, schedule, 'Advisor schedule updated');
  } catch (error) {
    return next(error);
  }
}

export async function submit(req, res, next) {
  try {
    const schedule = await submitAdvisorSchedule(req.params.id);
    return success(res, schedule, 'Advisor schedule submitted');
  } catch (error) {
    return next(error);
  }
}
