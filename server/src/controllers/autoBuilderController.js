import { acceptAutoScheduleProposal, proposeAutoSchedule } from '../services/autoBuilderService.js';
import { success } from '../utils/apiResponse.js';

export async function postProposeAutoSchedule(req, res, next) {
  try {
    const {
      termId = null,
      includeSuggestedCourses = false,
      excludedSignatures = [],
      randomizeTieBreaks = false,
    } = req.body || {};

    const data = await proposeAutoSchedule(req.params.studentId, {
      termId,
      includeSuggestedCourses: Boolean(includeSuggestedCourses),
      excludedSignatures: Array.isArray(excludedSignatures) ? excludedSignatures : [],
      randomizeTieBreaks: Boolean(randomizeTieBreaks),
    });
    return success(res, data);
  } catch (error) {
    return next(error);
  }
}

export async function postAcceptAutoSchedule(req, res, next) {
  try {
    const { proposalId } = req.body || {};
    const actorId = String(req.user?.id || req.user?._id || '');
    const data = await acceptAutoScheduleProposal(req.params.studentId, proposalId, actorId);
    return success(res, data, 'Auto-built schedule saved to draft.');
  } catch (error) {
    return next(error);
  }
}
