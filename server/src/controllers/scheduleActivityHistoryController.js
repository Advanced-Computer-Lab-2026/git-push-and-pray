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
import { success } from '../utils/apiResponse.js';
import {
  exportScheduleActivityHistoryCsv,
  listScheduleActivityHistory,
} from '../services/scheduleActivityHistoryService.js';

export async function list(req, res, next) {
  try {
    const data = await listScheduleActivityHistory(req.query);
    return success(res, data, 'Schedule activity history retrieved successfully.');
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
