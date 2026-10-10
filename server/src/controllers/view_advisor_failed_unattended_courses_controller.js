import {
  getMandatoryCourseCandidates,
  saveCourseAttendance,
  saveCourseRecord,
} from '../services/view_advisor_failed_unattended_courses_service.js';
import { success } from '../utils/apiResponse.js';

export async function getCandidates(req, res, next) {
  try {
    const result = await getMandatoryCourseCandidates(req.params.id);
    return success(res, result, 'Mandatory-course candidates retrieved successfully.');
  } catch (error) {
    return next(error);
  }
}

export async function putCourseRecord(req, res, next) {
  try {
    const record = await saveCourseRecord(req.params.id, req.params.courseId, req.body);
    return success(res, record, 'Student course record saved successfully.');
  } catch (error) {
    return next(error);
  }
}

export async function putCourseAttendance(req, res, next) {
  try {
    const attendance = await saveCourseAttendance(
      req.params.id,
      req.params.courseId,
      req.params.sessionKey,
      req.body,
    );
    return success(res, attendance, 'Course attendance saved successfully.');
  } catch (error) {
    return next(error);
  }
}
