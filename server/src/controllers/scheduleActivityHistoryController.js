import {
  getStudentScheduleHistory,
  listScheduleActivityHistory,
} from '../services/scheduleActivityHistoryService.js';
import { success } from '../utils/apiResponse.js';

export async function getStudentHistory(req, res, next) {
  try {
    return success(
      res,
      await getStudentScheduleHistory(req.params.studentId),
      'Student schedule activity history retrieved successfully.',
    );
  } catch (error) {
    return next(error);
  }
}

export async function getGlobalHistory(req, res, next) {
  try {
    return success(
      res,
      await listScheduleActivityHistory(req.query),
      'Schedule activity history retrieved successfully.',
    );
  } catch (error) {
    return next(error);
  }
}
