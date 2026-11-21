import { ROLES } from '../constants/roles.js';
import {
  checkAdvisingDeadlineReminders,
  getAdvisingDeadlineSummary,
} from '../services/advisingDeadlineReminderService.js';
import { success } from '../utils/apiResponse.js';

export async function triggerCheck(req, res, next) {
  try {
    return success(res, await checkAdvisingDeadlineReminders(), 'Advising deadline reminders checked.');
  } catch (error) {
    return next(error);
  }
}

export async function summary(req, res, next) {
  try {
    if (![ROLES.ADVISOR, ROLES.COORDINATOR, ROLES.ADMINISTRATOR].includes(req.user?.role)) {
      return res.status(403).json({ success: false, message: 'You are not allowed to view advising deadlines.' });
    }
    return success(res, await getAdvisingDeadlineSummary(req.user), 'Advising deadline summary retrieved.');
  } catch (error) {
    return next(error);
  }
}
