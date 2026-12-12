import {
  acknowledgeStudentRisk,
  getRiskSummary,
  getStudentRiskDetail,
  listStudentRisks,
} from '../services/riskRadarService.js';
import { success } from '../utils/apiResponse.js';

export async function getRiskList(req, res, next) {
  try {
    const advisorId = req.query.advisorId === 'me'
      ? String(req.user.id || req.user._id)
      : req.query.advisorId || null;

    const data = await listStudentRisks({
      level: req.query.level || null,
      advisorId,
      major: req.query.major || null,
      signal: req.query.signal || null,
      search: req.query.search || '',
      includeSnoozed: req.query.includeSnoozed !== 'false',
      page: req.query.page,
      limit: req.query.limit,
    });
    return success(res, data);
  } catch (error) {
    return next(error);
  }
}

export async function getRiskOverviewSummary(req, res, next) {
  try {
    const advisorId = req.query.advisorId === 'me'
      ? String(req.user.id || req.user._id)
      : req.query.advisorId || null;
    const data = await getRiskSummary({
      advisorId,
      major: req.query.major || null,
      level: req.query.level || null,
    });
    return success(res, data);
  } catch (error) {
    return next(error);
  }
}

export async function getRiskByStudent(req, res, next) {
  try {
    const data = await getStudentRiskDetail(req.params.studentId);
    return success(res, data);
  } catch (error) {
    return next(error);
  }
}

export async function postRiskReview(req, res, next) {
  try {
    const { note, snoozeUntil } = req.body || {};
    const data = await acknowledgeStudentRisk(req.params.studentId, req.user, {
      note,
      snoozeUntil,
    });
    return success(res, data, 'Student risk review recorded.');
  } catch (error) {
    return next(error);
  }
}
