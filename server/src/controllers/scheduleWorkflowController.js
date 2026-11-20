import { getValidation, markReady, processSchedule, reopenSchedule } from '../services/scheduleWorkflowService.js';

const actorOf = (req) => {
  const id = String(req.user?._id ?? req.user?.id ?? '');
  return /^[0-9a-fA-F]{24}$/.test(id) ? id : null;
};

// Same envelope as the shared error handler, plus `data` (the validation view) when a transition is refused.
const run = (handler, message, status = 200) => async (req, res, next) => {
  try {
    const data = await handler(req);
    res.status(status).json({ success: true, message, data });
  } catch (error) {
    if (error.data) {
      return res.status(error.statusCode || 409).json({ success: false, message: error.message, data: error.data });
    }
    return next(error);
  }
};

export const validation = run((req) => getValidation(req.params.studentId, req.query.termId), 'Schedule validation retrieved.');
export const ready = run((req) => markReady(req.params.studentId, actorOf(req), req.query.termId), 'Schedule marked ready for student review.');
export const processDraft = run((req) => processSchedule(req.params.studentId, actorOf(req), req.query.termId), 'Schedule processed.');
export const reopen = run((req) => reopenSchedule(req.params.studentId, req.body?.reason, actorOf(req), req.query.termId), 'Schedule reopened.');
