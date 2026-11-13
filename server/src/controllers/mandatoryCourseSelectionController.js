import { success } from '../utils/apiResponse.js';
import {
  addNonMandatoryCourse,
  createOpenDraft,
  getAdvisingOverview,
  getDraftCourseSelection,
  removeCourseFromDraft,
  selectMandatoryCourses,
} from '../services/mandatoryCourseSelectionService.js';

export async function viewAdvisingOverview(req, res) {
  return success(res, await getAdvisingOverview(req.params.id), 'Advising overview retrieved.');
}

export async function openDraft(req, res) {
  const actor = req.user?._id ?? req.user?.id;
  const data = await createOpenDraft(req.params.id, req.body?.termId, actor);
  return success(res, data, 'Draft schedule is open.');
}

export async function getDraftSelection(req, res, next) {
  try {
    const data = await getDraftCourseSelection(req.params.id, { termId: req.query.termId || null });
    return success(res, data, 'Draft course selection retrieved successfully.');
  } catch (error) {
    return next(error);
  }
}

export async function saveMandatorySelection(req, res, next) {
  try {
    const actorId = String(req.user?._id ?? req.user?.id ?? '');
    const data = await selectMandatoryCourses(req.params.id, req.body, actorId);
    return success(res, data, 'Mandatory courses updated in draft schedule.');
  } catch (error) {
    return next(error);
  }
}

export async function addNonMandatory(req, res, next) {
  try {
    const actorId = String(req.user?._id ?? req.user?.id ?? '');
    const data = await addNonMandatoryCourse(req.params.id, req.body, actorId);
    return success(res, data, 'Course added to draft schedule.', 201);
  } catch (error) {
    return next(error);
  }
}

export async function removeDraftCourse(req, res, next) {
  try {
    const data = await removeCourseFromDraft(req.params.id, req.params.courseId);
    return success(res, data, 'Course removed from draft schedule.');
  } catch (error) {
    return next(error);
  }
}

