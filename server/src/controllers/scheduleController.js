import StudentSchedule from '../models/StudentSchedule.js';
import { AppError } from '../utils/AppError.js';
import { success } from '../utils/apiResponse.js';
import {
  buildWeeklySchedule,
  currentUserId,
  groupSlotsByType,
  normalizeCode,
  sumCreditHours,
} from '../utils/schedule.js';

const requireProcessedSchedule = async (studentId) => {
  const schedule = await StudentSchedule.findOne({ student: studentId, status: 'Processed' })
    .sort({ processedAt: -1, createdAt: -1 })
    .lean();
  if (!schedule) throw new AppError('You do not have a processed schedule yet.', 404);
  return schedule;
};

// GET /api/schedules/me
// The student's registered courses + weekly calendar (the Req 33 page uses it for the course picker)
export async function getMySchedule(req, res) {
  const schedule = await requireProcessedSchedule(currentUserId(req));

  return success(
    res,
    {
      term: schedule.term,
      groupNumber: schedule.groupNumber ?? null,
      totalCreditHours: sumCreditHours(schedule.courses),
      courses: schedule.courses.map(({ courseCode, courseName, creditHours }) => ({
        courseCode,
        courseName,
        creditHours,
      })),
      week: buildWeeklySchedule(schedule.courses),
    },
    'Schedule retrieved successfully.',
  );
}

// Req 33: GET /api/schedules/me/courses/:courseCode
// Assigned lecture, tutorial and lab details of one registered course
export async function getMyCourseDetails(req, res) {
  const schedule = await requireProcessedSchedule(currentUserId(req));

  const wanted = normalizeCode(req.params.courseCode);
  const course = schedule.courses.find((c) => normalizeCode(c.courseCode) === wanted);
  if (!course) {
    throw new AppError(`${req.params.courseCode} is not one of your registered courses.`, 404);
  }

  const { lecture, tutorial, lab } = groupSlotsByType(course.slots);
  return success(
    res,
    {
      term: schedule.term,
      course: {
        courseCode: course.courseCode,
        courseName: course.courseName,
        creditHours: course.creditHours,
      },
      lecture,
      tutorial,
      lab,
    },
    'Course details retrieved successfully.',
  );
}
