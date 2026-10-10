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