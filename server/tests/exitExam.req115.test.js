import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import dns from 'node:dns';
import mongoose from 'mongoose';
import request from 'supertest';
import app from '../src/app.js';
import { env } from '../src/config/env.js';
import { createMockToken } from '../src/middleware/authMiddleware.js';
import ExitExamRequest from '../src/models/ExitExamRequest.js';

const oid = () => new mongoose.Types.ObjectId();
const BASE = '/api/my-exit-exam-requests';
const asStudent = (userId) => (req) =>
  req.set(
    'Authorization',
    `Bearer ${createMockToken({
      id: String(userId),
      role: 'advising-student',
      accountStatus: 'active',
    })}`,
  );
const users = {
  student: { _id: oid(), fullName: 'Youssef Karim', email: 'youssef.karim@student.guc.edu.eg' },
  otherStudent: { _id: oid(), fullName: 'Salma Hassan', email: 'salma.hassan@student.guc.edu.eg' },
  advisor: { _id: oid(), fullName: 'Dr. Tariq Mostafa', email: 'tariq.mostafa@guc.edu.eg' },
  coordinator: { _id: oid(), fullName: 'Dr. Nadia Mansour', email: 'nadia.mansour@guc.edu.eg' },
};
const profiles = {
  student: { _id: oid(), user: users.student._id, studentId: '58-10101' },
  otherStudent: { _id: oid(), user: users.otherStudent._id, studentId: '58-20202' },
};
const courses = {
  csen: { _id: oid(), code: 'CSEN 901', codeKey: 'csen 901', name: 'Artificial Intelligence' },
  math: { _id: oid(), code: 'MATH 1001', codeKey: 'math 1001', name: 'Mathematics' },
};
const requests = {
  pending: oid(),
  approved: oid(),
  rejected: oid(),
  otherStudent: oid(),
};

const testUser = (user) => ({ ...user, role: user === users.student || user === users.otherStudent ? 'advising-student' : user === users.advisor ? 'advisor' : 'coordinator' });

before(async () => {
  assert.ok(env.mongoDbName.startsWith('guc_test_'), 'refusing to run outside a guc_test_ database');
  if (env.mongoDnsServers.length > 0) dns.setServers(env.mongoDnsServers);
  await mongoose.connect(env.mongoUri, { dbName: env.mongoDbName, serverSelectionTimeoutMS: 15000 });
  await mongoose.connection.dropDatabase();
  await ExitExamRequest.init();

  const db = mongoose.connection.db;
  await db.collection('users').insertMany([
    testUser(users.student),
    testUser(users.otherStudent),
    testUser(users.advisor),
    testUser(users.coordinator),
  ]);
  await db.collection('studentprofiles').insertMany([
    { ...profiles.student, studentType: 'Advising Student', major: 'Computer Science', currentSemester: 5 },
    { ...profiles.otherStudent, studentType: 'Advising Student', major: 'Media Engineering', currentSemester: 7 },
  ]);
  await db.collection('courses').insertMany(Object.values(courses));
  await db.collection(ExitExamRequest.collection.name).insertMany([
    {
      _id: requests.pending,
      student: profiles.student._id,
      course: courses.csen._id,
      advisor: users.advisor._id,
      reason: 'The course is not offered before graduation.',
      status: 'Pending',
      responseNote: '',
      submittedAt: new Date('2026-03-01T10:00:00.000Z'),
    },
    {
      _id: requests.approved,
      student: profiles.student._id,
      course: courses.math._id,
      advisor: users.advisor._id,
      reason: 'No valid term placement remains.',
      status: 'Approved',
      responseNote: 'Approved for an exit exam.',
      reviewedBy: users.coordinator._id,
      reviewedAt: new Date('2026-03-03T10:00:00.000Z'),
      submittedAt: new Date('2026-03-02T10:00:00.000Z'),
    },
    {
      _id: requests.rejected,
      student: profiles.student._id,
      course: courses.csen._id,
      advisor: users.advisor._id,
      reason: 'The course is not offered before graduation.',
      status: 'Rejected',
      responseNote: 'The course must be placed in a valid term.',
      reviewedBy: users.coordinator._id,
      reviewedAt: new Date('2026-03-05T10:00:00.000Z'),
      submittedAt: new Date('2026-03-04T10:00:00.000Z'),
    },
    {
      _id: requests.otherStudent,
      student: profiles.otherStudent._id,
      course: courses.math._id,
      advisor: users.advisor._id,
      reason: 'Student-specific request.',
      status: 'Approved',
      responseNote: 'Not visible to another student.',
      reviewedBy: users.coordinator._id,
      reviewedAt: new Date('2026-03-06T10:00:00.000Z'),
      submittedAt: new Date('2026-03-05T10:00:00.000Z'),
    },
  ]);
});

after(async () => {
  if (env.mongoDbName.startsWith('guc_test_')) await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

test('Req 115: Advising student sees their exit-exam request status and Coordinator response', async () => {
  const res = await asStudent(users.student._id)(request(app).get(BASE));

  assert.equal(res.status, 200, res.text);
  assert.equal(res.body.data.requests.length, 3);

  const [rejected, approved, pending] = res.body.data.requests;
  assert.equal(rejected.id, String(requests.rejected));
  assert.equal(rejected.status, 'Rejected');
  assert.equal(rejected.responseNote, 'The course must be placed in a valid term.');
  assert.equal(rejected.course.code, 'CSEN 901');
  assert.equal(rejected.coordinator.fullName, users.coordinator.fullName);
  assert.ok(rejected.reviewedAt);

  assert.equal(approved.id, String(requests.approved));
  assert.equal(approved.status, 'Approved');
  assert.equal(approved.responseNote, 'Approved for an exit exam.');

  assert.equal(pending.id, String(requests.pending));
  assert.equal(pending.status, 'Pending');
  assert.equal(pending.responseNote, '');
  assert.equal(pending.coordinator, null);
});

test('Req 115: Student sees only their own requests', async () => {
  const res = await asStudent(users.otherStudent._id)(request(app).get(BASE));

  assert.equal(res.status, 200, res.text);
  assert.deepEqual(res.body.data.requests, [
    {
      id: String(requests.otherStudent),
      status: 'Approved',
      reason: 'Student-specific request.',
      responseNote: 'Not visible to another student.',
      submittedAt: '2026-03-05T10:00:00.000Z',
      reviewedAt: '2026-03-06T10:00:00.000Z',
      course: {
        id: String(courses.math._id),
        code: 'MATH 1001',
        name: 'Mathematics',
      },
      advisor: {
        id: String(users.advisor._id),
        fullName: users.advisor.fullName,
        email: users.advisor.email,
      },
      coordinator: {
        id: String(users.coordinator._id),
        fullName: users.coordinator.fullName,
        email: users.coordinator.email,
      },
    },
  ]);
});

test('Req 115: Request access is limited to authenticated advising students', async () => {
  assert.equal((await request(app).get(BASE)).status, 401);
  for (const role of ['normal-student', 'advisor', 'coordinator', 'administrator']) {
    assert.equal((await request(app).get(BASE).set('x-role', role)).status, 403, role);
  }
});
