import { errorResponse, success } from '../utils/apiResponse.js';
import {
  findProcessedScheduleForStudent,
  findStandardGroupsForTerm,
} from '../services/scheduleReadService.js';

const normalizeCourseCodes = (courses) =>
  [...new Set(
    (Array.isArray(courses) ? courses : [])
      .map((course) => String(course.courseCode ?? '').trim().toUpperCase())
      .filter(Boolean),
  )].sort();

const haveSameCourseCodes = (left, right) =>
  left.length === right.length && left.every((code, index) => code === right[index]);

export async function getSwapGroups(req, res) {
  try {
    const studentId = req.user?.id;
    if (!studentId) {
      return errorResponse(res, 'Authentication is required.', 401);
    }

    const schedule = await findProcessedScheduleForStudent(studentId);
    if (!schedule) {
      return success(
        res,
        { eligibleGroups: [] },
        'You do not have a processed schedule yet.',
      );
    }

    const subjects = normalizeCourseCodes(schedule.courses);
    if (subjects.length === 0) {
      return success(
        res,
        { eligibleGroups: [] },
        'No course subjects were found in your processed schedule.',
      );
    }

    const groups = await findStandardGroupsForTerm(schedule.term);
    const eligibleGroups = groups
      .filter((group) => {
        if (
          schedule.groupNumber != null &&
          String(group.groupNumber) === String(schedule.groupNumber)
        ) {
          return false;
        }

        return haveSameCourseCodes(subjects, normalizeCourseCodes(group.courses));
      })
      .map((group) => ({
        groupNumber: group.groupNumber,
        courses: (Array.isArray(group.courses) ? group.courses : []).map((course) => ({
          courseCode: course.courseCode,
          courseName: course.courseName,
          creditHours: course.creditHours,
          slots: (Array.isArray(course.slots) ? course.slots : []).map((slot) => ({
            type: slot.type,
            day: slot.day,
            startTime: slot.startTime,
            endTime: slot.endTime,
            room: slot.room,
            instructor: slot.instructor,
          })),
        })),
      }));

    return success(res, { eligibleGroups }, 'Eligible swap groups retrieved.');
  } catch (err) {
    return errorResponse(res, err.message || 'Failed to retrieve eligible swap groups.', 500);
  }
}