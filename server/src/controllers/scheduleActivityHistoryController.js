import { success } from '../utils/apiResponse.js';
import {
  exportScheduleActivityHistoryCsv,
  getStudentScheduleHistory,
  listRecordedScheduleHistory,
  listScheduleActivityHistory,
} from '../services/scheduleActivityHistoryService.js';

// Requirement 123: recorded history of one student (/api/schedule-history/student/:studentId).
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

// Requirement 123: recorded history of all students (/api/schedule-history).
export async function getGlobalHistory(req, res, next) {
  try {
    return success(
      res,
      await listRecordedScheduleHistory(req.query),
      'Schedule activity history retrieved successfully.',
    );
  } catch (error) {
    return next(error);
  }
}

// Requirements 124-125: filter and search schedule activity (/api/schedule-activity-history).
export async function list(req, res, next) {
  try {
    const data = await listScheduleActivityHistory(req.query);
    return success(res, data, 'Schedule activity history retrieved successfully.');
  } catch (error) {
    return next(error);
  }
}

// Requirement 126: export schedule activity as CSV (/api/schedule-activity-history/export).
export async function exportCsv(req, res, next) {
  try {
    const { csv, filename } = await exportScheduleActivityHistoryCsv(req.query);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.status(200).send(csv);
  } catch (error) {
    return next(error);
  }
}
