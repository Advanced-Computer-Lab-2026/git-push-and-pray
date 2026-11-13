import mongoose from 'mongoose';
import Course from '../models/Course.js';
import { AppError } from '../utils/AppError.js';
import { createExtraHoursRequest } from '../services/extraHoursRequestService.js';
import { success } from '../utils/apiResponse.js';
import {
  addNonMandatoryCourse,
  createOpenDraft,
  getAdvisingOverview,
  getDraftCourseSelection,
  removeCourseFromDraft,
  saveIncompleteDraft,
  selectMandatoryCourses,
  setBachelorProject,
} from '../services/mandatoryCourseSelectionService.js';

export async function viewAdvisingOverview(req, res) {
  return success(res, await getAdvisingOverview(req.params.id), 'Advising overview retrieved.');
}

export async function openDraft(req, res) {
  const actor = req.user?._id ?? req.user?.id;
  const data = await createOpenDraft(req.params.id, req.body?.termId, actor);
  return success(res, data, 'Draft schedule is open.');
}

export async function addBachelorProject(req, res) {
  const data = await setBachelorProject(req.params.id, req.body || {});
  return success(res, data, 'Bachelor project saved.');
}

export async function requestBachelorCompanions(req, res) {
  const { termId, courseIds } = req.body || {};
  if (!mongoose.isObjectIdOrHexString(termId) || !Array.isArray(courseIds) ||
    courseIds.length < 1 || courseIds.length > 4 || courseIds.some((id) => !mongoose.isObjectIdOrHexString(id))) {
    throw new AppError('Select an academic term and one to four companion courses.', 400);
  }
  const courses = await Course.find({ _id: { $in: courseIds } }).lean();
  if (courses.length !== courseIds.length) throw new AppError('Select distinct courses from the catalog.', 400);
  const data = await createExtraHoursRequest(String(req.user?._id ?? req.user?.id), {
    studentId: req.params.id,
    termId,
    isGraduatingWithinOneYear: true,
    courses: courses.map((course) => ({ course: course._id, code: course.code, name: course.name, creditHours: course.creditHours })),
  }, { bachelorCompanions: true });
  return success(res, data, 'Companion courses submitted for extra-hours approval.', 201);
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

export async function saveDraft(req, res) {
  const data = await saveIncompleteDraft(req.params.id, req.body?.termId);
  return success(res, data, 'Draft schedule saved.');
}

export async function removeNonMandatory(req, res) {
  const data = await removeCourseFromDraft(req.params.id, req.params.courseId, {
    termId: req.query.termId || null,
    onlyNonMandatory: true,
  });
  return success(res, data, 'Course removed from draft schedule.');
}

export async function removeDraftCourse(req, res, next) {
  try {
    const data = await removeCourseFromDraft(req.params.id, req.params.courseId);
    return success(res, data, 'Course removed from draft schedule.');
  } catch (error) {
    return next(error);
  }
}

