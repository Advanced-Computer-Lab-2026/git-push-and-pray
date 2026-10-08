import { SubmitOrupdateAdvisorSchedule } from '../services/submitUpdateadvisorschServices.js';
import { AppError } from '../utils/AppError.js';
import { success } from '../utils/apiResponse.js';

export async function updatePreferences(req, res, next) {
  try {
    const userId = req.user?._id ?? req.user?.id;
    if (!userId) {
      throw new AppError('Authentication is required to save scheduling preferences.', 401);
    }

    const preferences = await SubmitOrupdateAdvisorSchedule(userId, req.body);
    return success(res, preferences, 'Scheduling preferences saved.');
  } catch (error) {
    return next(error);
  }
}
