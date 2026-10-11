import AcademicTerm from '../models/AcademicTerm.js';
import StandardScheduleGroup from '../models/StandardScheduleGroup.js';
import StudentSchedule from '../models/StudentSchedule.js';

/**
 * The student's processed schedule shown by Reqs 32, 33, 34 and 49.
 * Uses the same rule as the weekly schedule (Req 31): the schedule of the term in progress,
 * otherwise the most recently updated processed schedule.
 * @param {string} studentId - the student's User _id
 */
export async function findProcessedScheduleForStudent(studentId) {
  const schedules = await StudentSchedule.find({ student: studentId, status: 'Processed' })
    .sort({ updatedAt: -1 })
    .lean();
  if (schedules.length === 0) return null;

  const now = new Date();
  const currentTerms = await AcademicTerm.find({
    'dates.termStart': { $lte: now },
    'dates.termEnd': { $gte: now },
  })
    .select('_id')
    .lean();
  const currentIds = new Set(currentTerms.map((term) => String(term._id)));
  return schedules.find((schedule) => currentIds.has(String(schedule.termId))) || schedules[0];
}

export async function getStudentCourseCodes(studentId) {
  const schedule = await findProcessedScheduleForStudent(studentId);
  if (!schedule) return [];

  const courseCodes = (Array.isArray(schedule.courses) ? schedule.courses : [])
    .map((course) => String(course.courseCode ?? '').trim().toUpperCase())
    .filter(Boolean);

  return [...new Set(courseCodes)].sort();
}

export async function findStandardGroupsForTerm(term) {
  if (!term?.academicYear || !term?.season) return [];

  return StandardScheduleGroup.find({
    'term.academicYear': term.academicYear,
    'term.season': term.season,
    published: true,
  }).lean();
}
