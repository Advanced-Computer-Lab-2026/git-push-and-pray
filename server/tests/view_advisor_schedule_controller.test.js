import test from 'node:test';
import assert from 'node:assert/strict';
import AcademicTerm from '../src/models/AcademicTerm.js';
import SchedulingPreference from '../src/models/view_advisor_schedule_model.js';
import StudentProfile from '../src/models/StudentProfile.js';
import {
  getStudentPreferences,
} from '../src/controllers/view_advisor_schedule_controller.js';
import { allowRoles } from '../src/middleware/roleMiddleware.js';
import { ROLES } from '../src/constants/roles.js';

const id = '507f1f77bcf86cd799439011';

test('preference schema supports grouped choices within each priority and optional notes', () => {
  const record = new SchedulingPreference({
    student: id,
    term: '507f1f77bcf86cd799439012',
    preferences: [
      {
        priority: 1,
        preferredDays: ['Tuesday', 'Thursday'],
        avoidedDays: ['Wednesday'],
        preferredTimeRanges: [{ start: '09:00', end: '13:00' }],
        avoidedTimeRanges: [{ start: '15:00', end: '17:00' }],
        preferredGroups: ['02', '03'],
        desiredDaysOff: ['Friday'],
        note: 'Optional priority note.',
      },
      {
        priority: 2,
        preferredDays: ['Monday'],
      },
    ],
  });

  assert.equal(record.validateSync(), undefined);
  assert.deepEqual(record.preferences[0].preferredGroups, ['02', '03']);
  assert.deepEqual(record.preferences[1].desiredDaysOff, []);
  assert.equal(record.preferences[1].note, undefined);
});

function query(value) {
  return {
    populate() { return this; },
    select() { return this; },
    sort() { return this; },
    lean() { return Promise.resolve(value); },
    then(resolve, reject) { return Promise.resolve(value).then(resolve, reject); },
  };
}

function response() {
  return {
    statusCode: null,
    body: null,
    status(statusCode) {
      this.statusCode = statusCode;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
}

test("Req 58 returns a student's preferences ordered by priority", async (t) => {
  let queriedStudent;
  const originals = {
    term: AcademicTerm.findById,
    student: StudentProfile.findOne,
    preference: SchedulingPreference.findOne,
  };
  t.after(() => {
    AcademicTerm.findById = originals.term;
    StudentProfile.findOne = originals.student;
    SchedulingPreference.findOne = originals.preference;
  });

  AcademicTerm.findById = () => query({ _id: id });
  StudentProfile.findOne = (filter) => {
    queriedStudent = filter;
    return query({
      _id: id,
      studentId: 'S12345',
      user: { role: ROLES.ADVISING_STUDENT },
    });
  };
  SchedulingPreference.findOne = () => query({
    preferences: [
      { priority: 2, preferredDays: ['Tuesday'], desiredDaysOff: ['Friday'] },
      { priority: 1, preferredDays: ['Monday'], preferredGroups: ['02'] },
    ],
    updatedAt: new Date('2026-10-01T10:00:00.000Z'),
  });

  const res = response();
  await getStudentPreferences({ params: { studentId: 'S12345' }, query: { termId: id } }, res);

  assert.equal(res.statusCode, 200);
  assert.deepEqual(queriedStudent, { studentId: 'S12345' });
  assert.deepEqual(res.body.data.preferences.map((item) => item.priority), [1, 2]);
  assert.deepEqual(res.body.data.preferences[0].preferredGroups, ['02']);
  assert.equal(res.body.data.lastUpdatedAt.toISOString(), '2026-10-01T10:00:00.000Z');
});

test('Req 58 returns an empty preference list when the student has not submitted preferences', async (t) => {
  const originals = {
    term: AcademicTerm.findById,
    student: StudentProfile.findOne,
    preference: SchedulingPreference.findOne,
  };
  t.after(() => {
    AcademicTerm.findById = originals.term;
    StudentProfile.findOne = originals.student;
    SchedulingPreference.findOne = originals.preference;
  });

  AcademicTerm.findById = () => query({ _id: id });
  StudentProfile.findOne = () => query({
    _id: id,
    studentId: 'S12345',
    user: { role: ROLES.ADVISING_STUDENT },
  });
  SchedulingPreference.findOne = () => query(null);

  const res = response();
  await getStudentPreferences({ params: { studentId: id }, query: { termId: id } }, res);

  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body.data.preferences, []);
  assert.equal(res.body.data.lastUpdatedAt, null);
});

test('Req 58 route rejects unauthenticated and unauthorized users', () => {
  const middleware = allowRoles(ROLES.ADVISOR, ROLES.COORDINATOR);
  const unauthenticatedResponse = response();
  middleware({}, unauthenticatedResponse, () => assert.fail('next should not run'));
  assert.equal(unauthenticatedResponse.statusCode, 401);

  const unauthorizedResponse = response();
  middleware({ user: { role: ROLES.ADVISING_STUDENT } }, unauthorizedResponse, () => assert.fail('next should not run'));
  assert.equal(unauthorizedResponse.statusCode, 403);

  for (const role of [ROLES.ADVISOR, ROLES.COORDINATOR]) {
    let nextCalled = false;
    middleware({ user: { role } }, response(), () => { nextCalled = true; });
    assert.equal(nextCalled, true);
  }
});
