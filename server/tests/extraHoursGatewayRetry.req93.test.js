// Req 93: An Advising Student retries a failed or cancelled third-party gateway payment.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import dns from 'node:dns';
import mongoose from 'mongoose';
import request from 'supertest';
import app from '../src/app.js';
import { env } from '../src/config/env.js';

const oid = () => new mongoose.Types.ObjectId();
const BASE = '/api/extra-hours-requests/approved';
const STUDENT_ID = '64f000000000000000000001';
const asStudent = (req) => req.set('x-role', 'advising-student');

const advisorId = oid();
const coordinatorId = oid();
const termId = oid();
const profileId = oid();
const courseId = oid();
const offeringId = oid();

const ids = {
  failedReq: oid(),
  cancelledReq: oid(),
  cleanReq: oid(),
};

const item = (cId, code, creditHours, isRepeated) => ({
  course: cId,
  code,
  name: `${code} name`,
  creditHours,
  isRepeated,
  pricePerHour: isRepeated ? 1000 : 800,
  subtotal: creditHours * (isRepeated ? 1000 : 800),
});

before(async () => {
  assert.ok(env.mongoDbName.startsWith('guc_test_'), 'refusing to run outside a guc_test_ database');
  if (env.mongoDnsServers.length > 0) dns.setServers(env.mongoDnsServers);
  await mongoose.connect(env.mongoUri, { dbName: env.mongoDbName, serverSelectionTimeoutMS: 15000 });
  await mongoose.connection.dropDatabase();

  const db = mongoose.connection.db;
  const student = new mongoose.Types.ObjectId(STUDENT_ID);

  await db.collection('users').insertMany([
    { _id: student, fullName: 'Student One', email: 'student.one@student.guc.edu.eg', role: 'advising-student', accountStatus: 'active' },
    { _id: advisorId, fullName: 'Advisor One', email: 'advisor.one@guc.edu.eg', role: 'advisor' },
    { _id: coordinatorId, fullName: 'Coord One', email: 'coord.one@guc.edu.eg', role: 'coordinator' },
  ]);

  await db.collection('studentprofiles').insertOne({
    _id: profileId,
    user: student,
    studentId: '52-10099',
    studentType: 'Advising Student',
    major: 'CS',
    currentSemester: 6,
    approvedCreditHourLimit: 18,
    pendingRequestTypes: ['Extra Hours'],
  });

  await db.collection('academicterms').insertOne({
    _id: termId,
    academicYear: '2026/2027',
    season: 'Spring',
  });

  await db.collection('courseofferings').insertOne({
    _id: offeringId,
    course: courseId,
    term: termId,
    published: true,
    slots: [],
  });

  await db.collection('schedules').insertOne({
    student: profileId,
    term: termId,
    status: 'draft',
    entries: [],
  });

  await db.collection('extrahoursrequests').insertMany([
    {
      _id: ids.failedReq,
      student,
      studentProfile: profileId,
      advisor: advisorId,
      term: termId,
      currency: 'EGP',
      courses: [item(courseId, 'CSEN 401', 2, true)],
      totalHours: 2,
      totalCost: 2000,
      standardAllowance: 18,
      coordinatorDecision: 'approved',
      decidedBy: coordinatorId,
      decidedAt: new Date('2026-10-05T10:00:00Z'),
      status: 'Awaiting Payment Choice',
      settlementOption: 'pay_now',
      settlementStatus: 'unsettled',
      createdAt: new Date('2026-10-01T10:00:00Z'),
    },
    {
      _id: ids.cancelledReq,
      student,
      studentProfile: profileId,
      advisor: advisorId,
      term: termId,
      currency: 'EGP',
      courses: [item(courseId, 'DE 404', 2, false)],
      totalHours: 2,
      totalCost: 1600,
      standardAllowance: 18,
      coordinatorDecision: 'approved',
      decidedBy: coordinatorId,
      decidedAt: new Date('2026-10-05T10:00:00Z'),
      status: 'Awaiting Payment Choice',
      settlementOption: 'pay_now',
      settlementStatus: 'unsettled',
      createdAt: new Date('2026-10-01T10:00:00Z'),
    },
    {
      _id: ids.cleanReq,
      student,
      studentProfile: profileId,
      advisor: advisorId,
      term: termId,
      currency: 'EGP',
      courses: [item(courseId, 'HUMA 101', 2, false)],
      totalHours: 2,
      totalCost: 1600,
      standardAllowance: 18,
      coordinatorDecision: 'approved',
      decidedBy: coordinatorId,
      decidedAt: new Date('2026-10-05T10:00:00Z'),
      status: 'Awaiting Payment Choice',
      settlementOption: 'pay_now',
      settlementStatus: 'unsettled',
      createdAt: new Date('2026-10-01T10:00:00Z'),
    },
  ]);
});

after(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

test('records a failed gateway attempt without activating hours or courses, then retries it successfully', async () => {
  const attemptRes = await asStudent(
    request(app)
      .post(`${BASE}/${ids.failedReq}/gateway-payments/attempt`)
      .send({
        outcome: 'failed',
        gatewayDetails: {
          cardholderName: 'Student One',
          cardNumber: '4111 1111 1111 1111',
          expiry: '12/28',
          cvv: '123',
        },
      }),
  );

  assert.equal(attemptRes.status, 200);
  assert.equal(attemptRes.body.data.attempt.status, 'failed');
  assert.equal(attemptRes.body.data.request.status, 'Awaiting Payment Choice');

  const retryRes = await asStudent(
    request(app)
      .post(`${BASE}/${ids.failedReq}/gateway-payments/retry`)
      .send({
        paymentId: attemptRes.body.data.attempt.id,
        gatewayDetails: {
          cardholderName: 'Student One',
          cardNumber: '4111 1111 1111 4242',
          expiry: '12/28',
          cvv: '456',
        },
      }),
  );

  assert.equal(retryRes.status, 200);
  assert.equal(retryRes.body.data.retriedFromStatus, 'failed');
  assert.equal(retryRes.body.data.payment.status, 'paid');
  assert.equal(retryRes.body.data.payment.cardLast4, '4242');
  assert.equal(retryRes.body.data.request.status, 'Paid');
  assert.equal(retryRes.body.data.activation.approvedCreditHourLimit, 20);
});

test('records a cancelled gateway attempt and retries it successfully', async () => {
  const attemptRes = await asStudent(
    request(app)
      .post(`${BASE}/${ids.cancelledReq}/gateway-payments/attempt`)
      .send({ outcome: 'cancelled' }),
  );
  assert.equal(attemptRes.status, 200);
  assert.equal(attemptRes.body.data.attempt.status, 'cancelled');

  const retryRes = await asStudent(
    request(app)
      .post(`${BASE}/${ids.cancelledReq}/gateway-payments/retry`)
      .send({
        gatewayDetails: {
          cardholderName: 'Student One',
          cardNumber: '5555 5555 5555 4444',
          expiry: '09/29',
          cvv: '999',
        },
      }),
  );

  assert.equal(retryRes.status, 200);
  assert.equal(retryRes.body.data.retriedFromStatus, 'cancelled');
  assert.equal(retryRes.body.data.payment.status, 'paid');
  assert.equal(retryRes.body.data.request.status, 'Paid');
});

test('returns 404 when attempting to retry a request with no failed or cancelled gateway attempts', async () => {
  const res = await asStudent(
    request(app)
      .post(`${BASE}/${ids.cleanReq}/gateway-payments/retry`)
      .send({
        gatewayDetails: {
          cardholderName: 'Student One',
          cardNumber: '4111 1111 1111 4242',
          expiry: '12/28',
          cvv: '123',
        },
      }),
  );
  assert.equal(res.status, 404);
});
