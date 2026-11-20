import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import dns from 'node:dns';
import mongoose from 'mongoose';
import request from 'supertest';
import app from '../src/app.js';
import { env } from '../src/config/env.js';
import { createMockToken } from '../src/middleware/authMiddleware.js';
import GraduationPlan from '../src/models/GraduationPlan.js';

const oid = () => new mongoose.Types.ObjectId();
const BASE = '/api/my-graduation-plan/accepted';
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
  noPlanStudent: { _id: oid(), fullName: 'Nadia Hassan', email: 'nadia.hassan@student.guc.edu.eg' },
  advisor: { _id: oid(), fullName: 'Dr. Tariq Mostafa', email: 'tariq.mostafa@guc.edu.eg' },
};
const profiles = {
  student: { _id: oid(), user: users.student._id, studentId: '58-10101' },
  otherStudent: { _id: oid(), user: users.otherStudent._id, studentId: '58-20202' },
  noPlanStudent: { _id: oid(), user: users.noPlanStudent._id, studentId: '58-30303' },
};
const plans = {
  olderAccepted: oid(),
  latestAccepted: oid(),
  submitted: oid(),
  draft: oid(),
  otherStudentAccepted: oid(),
};

before(async () => {
  assert.ok(env.mongoDbName.startsWith('guc_test_'), 'refusing to run outside a guc_test_ database');
  if (env.mongoDnsServers.length > 0) dns.setServers(env.mongoDnsServers);
  await mongoose.connect(env.mongoUri, { dbName: env.mongoDbName, serverSelectionTimeoutMS: 15000 });
  await mongoose.connection.dropDatabase();
  await GraduationPlan.init();

  const db = mongoose.connection.db;
  await db.collection('users').insertMany([
    { ...users.student, role: 'advising-student' },
    { ...users.otherStudent, role: 'advising-student' },
    { ...users.noPlanStudent, role: 'advising-student' },
    { ...users.advisor, role: 'advisor' },
  ]);
  await db.collection('studentprofiles').insertMany([
    { ...profiles.student, studentType: 'Advising Student', major: 'Computer Science', currentSemester: 5 },
    { ...profiles.otherStudent, studentType: 'Advising Student', major: 'Media Engineering', currentSemester: 7 },
    { ...profiles.noPlanStudent, studentType: 'Advising Student', major: 'Computer Science', currentSemester: 3 },
  ]);
  await db.collection('graduationplans').insertMany([
    {
      _id: plans.olderAccepted,
      student: profiles.student._id,
      advisor: users.advisor._id,
      status: 'Accepted',
      submittedAt: new Date('2026-03-01T10:00:00.000Z'),
      reviewedAt: new Date('2026-03-02T10:00:00.000Z'),
      responseNote: 'The remaining requirements can be completed within one year.',
      totalRemainingCreditHours: 8,
      remainingCourses: [
        {
          courseCode: 'CSEN 901',
          courseName: 'Artificial Intelligence',
          creditHours: 4,
          prerequisites: ['CSEN 301'],
          assignedTerm: 'Winter 2026/2027',
          offeringSeason: 'Winter',
          fulfillmentType: 'course',
          exitExamRequestId: null,
        },
        {
          courseCode: 'CSEN 1001',
          courseName: 'Computer and Network Security',
          creditHours: 4,
          prerequisites: [],
          assignedTerm: 'Spring 2027',
          offeringSeason: 'Spring',
          fulfillmentType: 'course',
          exitExamRequestId: null,
        },
      ],
    },
    {
      _id: plans.latestAccepted,
      student: profiles.student._id,
      advisor: users.advisor._id,
      status: 'Accepted',
      submittedAt: new Date('2026-04-01T10:00:00.000Z'),
      reviewedAt: new Date('2026-04-02T10:00:00.000Z'),
      responseNote: 'Updated plan accepted.',
      totalRemainingCreditHours: 4,
      remainingCourses: [
        {
          courseCode: 'CSEN 1001',
          courseName: 'Computer and Network Security',
          creditHours: 4,
          prerequisites: [],
          assignedTerm: 'Spring 2027',
          offeringSeason: 'Spring',
          fulfillmentType: 'course',
          exitExamRequestId: null,
        },
      ],
    },
    {
      _id: plans.submitted,
      student: profiles.student._id,
      advisor: users.advisor._id,
      status: 'Submitted',
      submittedAt: new Date('2026-05-01T10:00:00.000Z'),
      remainingCourses: [{ courseCode: 'MATH 1001', courseName: 'Mathematics', creditHours: 4 }],
    },
    {
      _id: plans.draft,
      student: profiles.student._id,
      advisor: users.advisor._id,
      status: 'Draft',
      remainingCourses: [{ courseCode: 'PHYS 1001', courseName: 'Physics', creditHours: 4 }],
    },
    {
      _id: plans.otherStudentAccepted,
      student: profiles.otherStudent._id,
      advisor: users.advisor._id,
      status: 'Accepted',
      reviewedAt: new Date('2026-05-02T10:00:00.000Z'),
      remainingCourses: [{ courseCode: 'DMET 1001', courseName: 'Image Processing', creditHours: 4 }],
    },
  ]);
});

after(async () => {
  if (env.mongoDbName.startsWith('guc_test_')) await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

test('Req 114: Advising student sees their latest accepted plan and its course details only', async () => {
  const res = await asStudent(users.student._id)(request(app).get(BASE));

  assert.equal(res.status, 200, res.text);
  assert.equal(res.body.data.plan.id, String(plans.latestAccepted));
  assert.equal(res.body.data.plan.status, 'Accepted');
  assert.equal(res.body.data.plan.responseNote, 'Updated plan accepted.');
  assert.equal(res.body.data.plan.totalRemainingCreditHours, 4);
  assert.deepEqual(res.body.data.plan.remainingCourses, [
    {
      courseCode: 'CSEN 1001',
      courseName: 'Computer and Network Security',
      creditHours: 4,
      prerequisites: [],
      assignedTerm: 'Spring 2027',
      offeringSeason: 'Spring',
      fulfillmentType: 'course',
      exitExamRequestId: null,
    },
  ]);
  assert.equal(res.body.data.plan.advisor.fullName, users.advisor.fullName);

  const visibleCourses = res.body.data.plan.remainingCourses.map((course) => course.courseCode);
  assert.equal(visibleCourses.includes('MATH 1001'), false);
  assert.equal(visibleCourses.includes('PHYS 1001'), false);
  assert.equal(visibleCourses.includes('DMET 1001'), false);
});

test('Req 114: Returns not found when the advising student has no accepted plan', async () => {
  const res = await asStudent(users.noPlanStudent._id)(request(app).get(BASE));

  assert.equal(res.status, 404);
  assert.match(res.body.message, /do not have an accepted graduation plan/i);
});

test('Req 114: Only authenticated advising students can view accepted graduation plans', async () => {
  assert.equal((await request(app).get(BASE)).status, 401);
  for (const role of ['normal-student', 'advisor', 'coordinator', 'administrator']) {
    assert.equal((await request(app).get(BASE).set('x-role', role)).status, 403, role);
  }
});
