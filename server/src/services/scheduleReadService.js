import StandardScheduleGroup from '../models/StandardScheduleGroup.js';

const SCHEDULE_MODEL_PATH = '../models/StudentSchedule.js';

export async function findProcessedScheduleForStudent(studentId) {
  let StudentSchedule;
  try {
    ({ default: StudentSchedule } = await import(SCHEDULE_MODEL_PATH));
  } catch {
    // Replace with the real model when Req 30 lands.
    return null;
  }

  const schedule = await StudentSchedule.findOne({
    student: studentId,
    status: 'Processed',
  })
    .sort({ createdAt: -1 })
    .lean();

  return schedule ?? null;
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