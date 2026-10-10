import { errorResponse, success } from '../utils/apiResponse.js';
import { findProcessedScheduleForStudent } from '../services/scheduleReadService.js';

const requireStudentIdentity = (req, res) => {
  if (!req.user?.id) {
    errorResponse(res, 'Authentication is required.', 401);
    return false;
  }
  return true;
};

const normalizeCourseCode = (courseCode) =>
  String(courseCode ?? '').replace(/\s+/g, '').toUpperCase();

const getSlotsByType = (slots, type) =>
  slots.filter((slot) => String(slot?.type ?? '').toLowerCase() === type);

export async function getMySchedule(req, res) {
  try {
    if (!requireStudentIdentity(req, res)) return;

    const schedule = await findProcessedScheduleForStudent(req.user.id);
    if (!schedule) {
      return success(
        res,
        { term: null, groupNumber: null, courses: [], totalCreditHours: 0 },
        'There is no processed schedule yet.',
      );
    }

    const courses = (Array.isArray(schedule.courses) ? schedule.courses : []).map((course) => ({
      courseCode: course.courseCode,
      courseName: course.courseName,
      creditHours: course.creditHours,
    }));
    const totalCreditHours = courses.reduce(
      (total, course) => total + (Number(course.creditHours) || 0),
      0,
    );

    return success(
      res,
      { term: schedule.term ?? null, groupNumber: schedule.groupNumber ?? null, courses, totalCreditHours },
      'Schedule retrieved successfully.',
    );
  } catch (err) {
    return errorResponse(res, err.message || 'Failed to retrieve schedule.', 500);
  }
}

export async function getMyCourseDetails(req, res) {
  try {
    if (!requireStudentIdentity(req, res)) return;

    const schedule = await findProcessedScheduleForStudent(req.user.id);
    if (!schedule) {
      return errorResponse(res, 'There is no processed schedule yet.', 404);
    }

    const wantedCode = normalizeCourseCode(req.params.courseCode);
    const course = (Array.isArray(schedule.courses) ? schedule.courses : []).find(
      (item) => normalizeCourseCode(item.courseCode) === wantedCode,
    );
    if (!course) {
      return errorResponse(res, 'The selected course is not in your processed schedule.', 404);
    }

    const slots = Array.isArray(course.slots) ? course.slots : [];
    return success(
      res,
      {
        term: schedule.term ?? null,
        course: {
          courseCode: course.courseCode,
          courseName: course.courseName,
          creditHours: course.creditHours,
        },
        lecture: getSlotsByType(slots, 'lecture'),
        tutorial: getSlotsByType(slots, 'tutorial'),
        lab: getSlotsByType(slots, 'lab'),
      },
      'Course details retrieved successfully.',
    );
  } catch (err) {
    return errorResponse(res, err.message || 'Failed to retrieve course details.', 500);
  }
}