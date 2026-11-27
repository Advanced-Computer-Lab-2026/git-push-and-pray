import { ROLES } from '../constants/roles.js';
import { findProcessedScheduleForStudent } from '../services/scheduleReadService.js';
import { buildWeek as buildFullWeek } from '../services/weeklyScheduleService.js';
import { errorResponse, success } from '../utils/apiResponse.js';
import { buildPdf } from '../utils/pdf.js';

const TEACHING_DAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday'];

const buildWeek = (courses) =>
  TEACHING_DAYS.map((day) => {
    const sessions = [];
    for (const course of courses) {
      for (const slot of Array.isArray(course.slots) ? course.slots : []) {
        if (slot.day !== day) continue;

        sessions.push({
          courseCode: course.courseCode,
          courseName: course.courseName,
          type: slot.type,
          startTime: slot.startTime,
          endTime: slot.endTime,
          room: slot.room ?? '',
          instructor: slot.instructor ?? '',
        });
      }
    }

    sessions.sort((left, right) => String(left.startTime).localeCompare(String(right.startTime)));
    return { day, sessions };
  });

const formatTerm = (term) =>
  [term?.season, term?.academicYear].filter(Boolean).join(' ') || 'Term';

export async function getMyProcessedSchedule(req, res) {
  try {
    const studentId = req.user?.id;
    if (!studentId) {
      return errorResponse(res, 'Authentication is required.', 401);
    }

    if ([ROLES.ADVISOR, ROLES.COORDINATOR].includes(req.user.role)) {
      return errorResponse(res, 'This page is for students only.', 403);
    }

    if (![ROLES.NORMAL_STUDENT, ROLES.ADVISING_STUDENT].includes(req.user.role)) {
      return errorResponse(res, 'This page is for students only.', 403);
    }

    const schedule = await findProcessedScheduleForStudent(studentId);
    if (!schedule) {
      return success(
        res,
        { term: null, groupNumber: null, totalCreditHours: 0, week: [] },
        'No processed schedule yet.',
      );
    }

    const courses = Array.isArray(schedule.courses) ? schedule.courses : [];
    const totalCreditHours = courses.reduce(
      (total, course) => total + (Number(course.creditHours) || 0),
      0,
    );
    if (req.query?.format === 'pdf') {
      const termLabel = formatTerm(schedule.term);
      buildPdf({
        title: `Processed Schedule - ${termLabel}`,
        termLabel,
        groupNumber: schedule.groupNumber ?? null,
        totalCreditHours,
        week: buildFullWeek(courses),
        res,
      });
      return;
    }

    return success(
      res,
      {
        term: schedule.term ?? null,
        groupNumber: schedule.groupNumber ?? null,
        totalCreditHours,
        week: buildWeek(courses),
      },
      'Processed schedule retrieved.',
    );
  } catch (err) {
    if (res.headersSent) return;
    return errorResponse(res, err.message || 'Failed to retrieve processed schedule.', 500);
  }
}
