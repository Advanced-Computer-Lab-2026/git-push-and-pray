// Req 31: which schedule each role sees. Service tests use mocked models (no database).
import test from 'node:test';
import assert from 'node:assert/strict';
import AcademicTerm from '../src/models/AcademicTerm.js';
import StudentProfile from '../src/models/StudentProfile.js';
import StudentSchedule from '../src/models/StudentSchedule.js';
import { getMyWeeklySchedule, getStudentWeeklySchedule } from '../src/services/weeklyScheduleService.js';

const PROFILE_ID = '64f0000000000000000000e1';
const course = (code, slots) => ({ courseCode: code, courseName: `${code} name`, creditHours: 6, slots });
const SCHEDULES = {
  Draft: { status: 'Draft', termId: 't1', term: { season: 'Spring', academicYear: '2026/2027' }, groupNumber: 'Advising', courses: [course('CSEN 501', [{ type: 'lecture', groupNumber: 'L1', day: 'Monday', startTime: '08:30', endTime: '10:00' }])] },
  'Ready for Student Review': { status: 'Ready for Student Review', termId: 't1', term: { season: 'Spring', academicYear: '2026/2027' }, groupNumber: 'Advising', courses: [course('MATH 501', [{ type: 'lecture', groupNumber: 'L1', day: 'Sunday', startTime: '08:30', endTime: '10:00' }])] },
  Processed: { status: 'Processed', termId: 't1', term: { season: 'Spring', academicYear: '2026/2027' }, groupNumber: '1', courses: [course('CSEN 102', [{ type: 'lecture', groupNumber: 'L1', day: 'Saturday', startTime: '08:30', endTime: '10:00' }, { type: 'tutorial', groupNumber: 'T1', day: 'Tuesday', startTime: '12:00', endTime: '13:30' }])] },
};

const chain = (result) => {
  const query = { populate: () => query, select: () => query, sort: () => query, lean: async () => result, then: (resolve, reject) => Promise.resolve(result).then(resolve, reject) };
  return query;
};

// `stored` = the statuses of this student's schedules in the database.
async function withStudent({ role, stored }, run) {
  const profile = { _id: PROFILE_ID, studentId: '52-10001', major: 'CS', currentSemester: 5, user: { _id: 'student-user', role, fullName: 'Student', email: 's@student.guc.edu.eg' } };
  const originals = [StudentProfile.findOne, StudentProfile.findById, StudentSchedule.find, AcademicTerm.find];
  StudentProfile.findOne = () => chain(profile);
  StudentProfile.findById = () => chain(profile);
  StudentSchedule.find = (filter) => chain(stored.map((status) => SCHEDULES[status]).filter((schedule) => !filter.status || filter.status.$in.includes(schedule.status)));
  AcademicTerm.find = () => chain([]);
  try {
    return await run();
  } finally {
    [StudentProfile.findOne, StudentProfile.findById, StudentSchedule.find, AcademicTerm.find] = originals;
  }
}

test('Req 31: a normal student sees their processed schedule as a weekly calendar with days off', async () => {
  const data = await withStudent({ role: 'normal-student', stored: ['Processed'] }, () =>
    getMyWeeklySchedule({ _id: 'student-user', role: 'normal-student' }));
  assert.equal(data.schedule.status, 'Processed');
  assert.deepEqual(data.schedule.week.map((day) => day.day), ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday']);
  assert.deepEqual(data.schedule.daysOff, ['Sunday', 'Monday', 'Wednesday', 'Thursday', 'Friday']);
});

test('Req 31: an advising student never sees an incomplete draft, only Ready for Student Review or Processed', async () => {
  const draftOnly = await withStudent({ role: 'advising-student', stored: ['Draft'] }, () =>
    getMyWeeklySchedule({ _id: 'student-user', role: 'advising-student' }));
  assert.equal(draftOnly.schedule, null);

  const review = await withStudent({ role: 'advising-student', stored: ['Draft', 'Ready for Student Review'] }, () =>
    getMyWeeklySchedule({ _id: 'student-user', role: 'advising-student' }));
  assert.equal(review.schedule.status, 'Ready for Student Review');

  const processed = await withStudent({ role: 'advising-student', stored: ['Processed'] }, () =>
    getMyWeeklySchedule({ _id: 'student-user', role: 'advising-student' }));
  assert.equal(processed.schedule.status, 'Processed');
});

test('Req 31: a student with no schedule gets schedule = null (the friendly empty state), not an error', async () => {
  const data = await withStudent({ role: 'normal-student', stored: [] }, () =>
    getMyWeeklySchedule({ _id: 'student-user', role: 'normal-student' }));
  assert.equal(data.schedule, null);
  assert.equal(data.student.studentId, '52-10001');
});

test('Req 31: advisors, coordinators and administrators see an advising student\'s draft; advisors cannot open normal students', async () => {
  for (const role of ['advisor', 'coordinator', 'administrator']) {
    const data = await withStudent({ role: 'advising-student', stored: ['Draft'] }, () =>
      getStudentWeeklySchedule({ _id: 'staff', role }, PROFILE_ID));
    assert.equal(data.schedule.status, 'Draft', role);
  }
  await assert.rejects(
    withStudent({ role: 'normal-student', stored: ['Processed'] }, () => getStudentWeeklySchedule({ _id: 'staff', role: 'advisor' }, PROFILE_ID)),
    (error) => error.statusCode === 403,
  );
});
