// Reqs 4, 6, 14, 15: normal students never have (or show) an assigned advisor.
// Controller tests use mocked models (no database).
import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import StudentProfile, { StudentSearchProfile } from '../src/models/StudentProfile.js';
import User from '../src/models/User.js';
import Schedule from '../src/models/Schedule.js';
import StudentSchedule from '../src/models/StudentSchedule.js';
import { getMyProfile } from '../src/controllers/userController.js';
import { getMyStudentProfile, listStudents } from '../src/controllers/studentController.js';
import { presentProfileAdvisor } from '../src/utils/studentAdvisor.js';

const ADVISOR = { _id: '64f0000000000000000000a1', fullName: 'Mona Adel', email: 'seed.advisor1@guc.edu.eg' };
const STALE_HISTORY = [{ advisor: ADVISOR._id, assignedAt: new Date('2026-01-01'), removedAt: null }];

const response = () => ({
  status(code) { this.statusCode = code; return this; },
  json(body) { this.body = body; return this; },
});
const chain = (result) => {
  const query = { populate: () => query, select: () => query, sort: () => query, lean: async () => result, then: (resolve, reject) => Promise.resolve(result).then(resolve, reject) };
  return query;
};

async function withMocks(pairs, run) {
  const originals = pairs.map(([target, key]) => [target, key, target[key]]);
  pairs.forEach(([target, key, value]) => { target[key] = value; });
  const readyState = mongoose.connection.readyState;
  mongoose.connection.readyState = 1;
  try {
    return await run();
  } finally {
    originals.forEach(([target, key, value]) => { target[key] = value; });
    mongoose.connection.readyState = readyState;
  }
}

test('Req 4: a normal student\'s own profile never shows an advisor, even with a stale reference', async () => {
  const res = response();
  await withMocks(
    [[StudentProfile, 'findOne', () => ({ populate: async () => ({ studentId: '64-88888', advisor: ADVISOR }) })]],
    () => getMyProfile({ user: { _id: 'u1', role: 'normal-student', fullName: 'Normal', email: 'normal@student.guc.edu.eg' } }, res, assert.fail),
  );
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.data.assignedAdvisor, null);
});

test('Req 4: an advising student\'s own profile still shows the assigned advisor', async () => {
  const res = response();
  await withMocks(
    [[StudentProfile, 'findOne', () => ({ populate: async () => ({ studentId: '52-10001', advisor: ADVISOR }) })]],
    () => getMyProfile({ user: { _id: 'u2', role: 'advising-student', fullName: 'Ahmed', email: 'a@student.guc.edu.eg' } }, res, assert.fail),
  );
  assert.deepEqual(res.body.data.assignedAdvisor, { id: ADVISOR._id, fullName: ADVISOR.fullName, email: ADVISOR.email });
});

test('Req 4: GET /api/students/profile returns no advisor or advisor history for a normal student', async () => {
  const res = response();
  const populated = {
    _id: 'p1',
    studentId: '64-88888',
    user: { _id: '64f0000000000000000000c1', role: 'normal-student', fullName: 'Normal' },
    advisor: ADVISOR,
    advisorHistory: STALE_HISTORY,
  };
  await withMocks(
    [
      [StudentProfile, 'findOne', async () => ({ _id: 'p1' })],
      [StudentProfile, 'findById', () => chain(populated)],
    ],
    () => getMyStudentProfile({ user: { _id: '64f0000000000000000000c1', role: 'normal-student' } }, res, assert.fail),
  );
  const data = res.body.data;
  assert.equal(res.statusCode, 200);
  assert.deepEqual(
    [data.advisor, data.assignedAdvisor, data.advisorName, data.advisorEmail, data.advisorHistory],
    [null, null, null, null, []],
  );
});

test('Reqs 6, 8: the student list blanks advisor fields of normal students and keeps advising students\' advisors', async () => {
  const res = response();
  const profiles = [
    { _id: 'p1', studentId: '52-10001', user: { _id: 'u1', role: 'advising-student', fullName: 'Ahmed' }, advisor: ADVISOR },
    { _id: 'p2', studentId: '64-88888', user: { _id: 'u2', role: 'normal-student', fullName: 'Normal' }, advisor: ADVISOR },
  ];
  await withMocks(
    [
      [User, 'find', () => chain([{ _id: 'u1' }, { _id: 'u2' }])],
      [StudentSearchProfile, 'find', () => chain(profiles)],
      [StudentProfile, 'distinct', async () => []],
      [Schedule, 'find', () => chain([])],
      [StudentSchedule, 'find', () => chain([])],
    ],
    () => listStudents({ query: {} }, res, assert.fail),
  );
  const [advising, normal] = res.body.data;
  assert.equal(advising.advisor, 'Mona Adel');
  assert.deepEqual(
    [normal.advisor, normal.advisorEmail, normal.advisorId, normal.assignedAdvisor],
    [null, null, null, null],
  );
});

test('Reqs 6, 8: filtering by advisor (or "Unassigned") only searches advising students', async () => {
  const res = response();
  let userQuery;
  await withMocks(
    [[User, 'find', (query) => { userQuery = query; return chain([]); }]],
    () => listStudents({ query: { assignedAdvisor: '__unassigned__' } }, res, assert.fail),
  );
  assert.deepEqual(userQuery.role.$in, ['advising-student']);
});

test('login / me payload: a normal student\'s stored profile is returned without advisor data', () => {
  const stored = { toJSON: () => ({ studentId: '64-88888', advisor: ADVISOR, advisorHistory: STALE_HISTORY }) };
  assert.deepEqual(presentProfileAdvisor(stored, 'normal-student'), { studentId: '64-88888', advisor: null, advisorHistory: [] });
  assert.equal(presentProfileAdvisor(stored, 'advising-student').advisor, ADVISOR);
});
