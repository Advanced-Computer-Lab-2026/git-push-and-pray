// Req 95: Advising Student / Advisor / Coordinator views the status and decision history of an extra-hours request.
// The history shows the Coordinator decision and whether the request is:
// Awaiting Payment Choice, Paid, Deferred to Next Installment, Failed, Cancelled or Refunded.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import dns from 'node:dns';
import mongoose from 'mongoose';
import request from 'supertest';
import app from '../src/app.js';
import { env } from '../src/config/env.js';

const oid = () => new mongoose.Types.ObjectId();
const ENDPOINT = '/api/extra-hours-requests/status-history';
const STUDENT_ID = '64f000000000000000000001';

const advisorId = oid();
const coordinatorId = oid();
const termId = oid();
const profileId = oid();
const otherStudentId = oid();
const otherProfileId = oid();

const reqAwaitingId = oid();
const reqPaidId = oid();
const reqDeferredId = oid();
const reqFailedId = oid();
const reqCancelledId = oid();
const reqRefundedId = oid();

before(async () => {
  assert.ok(env.mongoDbName.startsWith('guc_test_'), 'refusing to run outside a guc_test_ database');
  if (env.mongoDnsServers.length > 0) dns.setServers(env.mongoDnsServers);
  await mongoose.connect(env.mongoUri, { dbName: env.mongoDbName, serverSelectionTimeoutMS: 15000 });
  await mongoose.connection.dropDatabase();

  const db = mongoose.connection.db;
  const student = new mongoose.Types.ObjectId(STUDENT_ID);

  await db.collection('users').insertMany([
    { _id: student, fullName: 'Farida Nasser', email: 'farida.nasser@student.guc.edu.eg', role: 'advising-student' },
    { _id: otherStudentId, fullName: 'Hassan Mahmoud', email: 'hassan.mahmoud@student.guc.edu.eg', role: 'advising-student' },
    { _id: advisorId, fullName: 'Dr. Advisor', email: 'advisor@guc.edu.eg', role: 'advisor' },
    { _id: coordinatorId, fullName: 'Dr. Coordinator', email: 'coord@guc.edu.eg', role: 'coordinator' },
  ]);

  await db.collection('studentprofiles').insertMany([
    { _id: profileId, user: student, studentId: '49-10010', major: 'CSEN', currentSemester: 7 },
    { _id: otherProfileId, user: otherStudentId, studentId: '46-10007', major: 'DMET', currentSemester: 8 },
  ]);

  await db.collection('academicterms').insertOne({
    _id: termId,
    academicYear: '2026/2027',
    season: 'Spring',
  });

  await db.collection('extrahoursrequests').insertMany([
    {
      _id: reqAwaitingId,
      student,
      studentProfile: profileId,
      advisor: advisorId,
      term: termId,
      currency: 'EGP',
      courses: [{ code: 'CSEN 703', name: 'Analysis of Algorithms', creditHours: 2, isRepeated: false, pricePerHour: 800, subtotal: 1600 }],
      totalHours: 2,
      totalCost: 1600,
      coordinatorDecision: 'approved',
      decidedBy: coordinatorId,
      status: 'Awaiting Payment Choice',
      settlementOption: null,
      settlementStatus: 'unsettled',
      createdAt: new Date('2026-10-01T10:00:00Z'),
    },
    {
      _id: reqPaidId,
      student,
      studentProfile: profileId,
      advisor: advisorId,
      term: termId,
      currency: 'EGP',
      courses: [{ code: 'CSEN 501', name: 'Databases I', creditHours: 3, isRepeated: true, pricePerHour: 1000, subtotal: 3000 }],
      totalHours: 3,
      totalCost: 3000,
      coordinatorDecision: 'approved',
      decidedBy: coordinatorId,
      status: 'Paid',
      settlementOption: 'pay_now',
      settlementStatus: 'paid',
      createdAt: new Date('2026-10-02T10:00:00Z'),
    },
    {
      _id: reqDeferredId,
      student,
      studentProfile: profileId,
      advisor: advisorId,
      term: termId,
      currency: 'EGP',
      courses: [{ code: 'HUMA 201', name: 'Academic Writing', creditHours: 2, isRepeated: false, pricePerHour: 800, subtotal: 1600 }],
      totalHours: 2,
      totalCost: 1600,
      coordinatorDecision: 'approved',
      decidedBy: coordinatorId,
      status: 'Deferred to Next Installment',
      settlementOption: 'next_installment',
      settlementStatus: 'deferred',
      createdAt: new Date('2026-10-03T10:00:00Z'),
    },
    {
      _id: reqFailedId,
      student: otherStudentId,
      studentProfile: otherProfileId,
      advisor: advisorId,
      term: termId,
      currency: 'EGP',
      courses: [{ code: 'DMET 502', name: 'Computer Graphics', creditHours: 2, isRepeated: false, pricePerHour: 800, subtotal: 1600 }],
      totalHours: 2,
      totalCost: 1600,
      coordinatorDecision: 'approved',
      decidedBy: coordinatorId,
      status: 'Awaiting Payment Choice',
      settlementOption: 'pay_now',
      settlementStatus: 'unsettled',
      createdAt: new Date('2026-10-04T10:00:00Z'),
    },
    {
      _id: reqCancelledId,
      student: otherStudentId,
      studentProfile: otherProfileId,
      advisor: advisorId,
      term: termId,
      currency: 'EGP',
      courses: [{ code: 'DMET 601', name: 'Media Design', creditHours: 2, isRepeated: false, pricePerHour: 800, subtotal: 1600 }],
      totalHours: 2,
      totalCost: 1600,
      coordinatorDecision: 'approved',
      decidedBy: coordinatorId,
      status: 'Awaiting Payment Choice',
      settlementOption: 'pay_now',
      settlementStatus: 'unsettled',
      createdAt: new Date('2026-10-05T10:00:00Z'),
    },
    {
      _id: reqRefundedId,
      student: otherStudentId,
      studentProfile: otherProfileId,
      advisor: advisorId,
      term: termId,
      currency: 'EGP',
      courses: [{ code: 'DE 404', name: 'German IV', creditHours: 1, isRepeated: false, pricePerHour: 800, subtotal: 800 }],
      totalHours: 1,
      totalCost: 800,
      coordinatorDecision: 'approved',
      decidedBy: coordinatorId,
      status: 'Refunded',
      settlementOption: 'pay_now',
      settlementStatus: 'refunded',
      createdAt: new Date('2026-10-06T10:00:00Z'),
    },
  ]);

  await db.collection('extrahourspayments').insertMany([
    {
      request: reqPaidId,
      student,
      studentProfile: profileId,
      method: 'wallet',
      amount: 3000,
      currency: 'EGP',
      status: 'paid',
      transactionReference: 'EHP-PAID-001',
      paidAt: new Date('2026-10-02T12:00:00Z'),
    },
    {
      request: reqFailedId,
      student: otherStudentId,
      studentProfile: otherProfileId,
      method: 'gateway',
      amount: 1600,
      currency: 'EGP',
      status: 'failed',
      transactionReference: 'EHP-FAIL-001',
      cardLast4: '4242',
      paidAt: new Date('2026-10-04T12:00:00Z'),
    },
    {
      request: reqCancelledId,
      student: otherStudentId,
      studentProfile: otherProfileId,
      method: 'gateway',
      amount: 1600,
      currency: 'EGP',
      status: 'cancelled',
      transactionReference: 'EHP-CANC-001',
      cardLast4: '1111',
      paidAt: new Date('2026-10-05T12:00:00Z'),
    },
    {
      request: reqRefundedId,
      student: otherStudentId,
      studentProfile: otherProfileId,
      method: 'wallet',
      amount: 800,
      currency: 'EGP',
      status: 'refunded',
      transactionReference: 'EHP-REF-001',
      paidAt: new Date('2026-10-06T12:00:00Z'),
    },
  ]);

  await db.collection('extrahoursdeferredcharges').insertOne({
    request: reqDeferredId,
    student,
    studentProfile: profileId,
    term: termId,
    installmentLabel: 'Next University Installment (Spring 2026/2027)',
    amountDue: 1600,
    currency: 'EGP',
    status: 'outstanding',
    deferredChargeReference: 'EHD-DEF-001',
    confirmedAt: new Date('2026-10-03T12:00:00Z'),
  });
});

after(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

test('advising-student sees only their own requests with Coordinator decision and statuses', async () => {
  const res = await request(app).get(ENDPOINT).set('x-role', 'advising-student');
  assert.equal(res.status, 200);
  const { requests } = res.body.data;
  assert.equal(requests.length, 3);
  assert.deepEqual(
    requests.map((r) => ({ decision: r.coordinatorDecision, status: r.currentStatus })),
    [
      { decision: 'Approved', status: 'Deferred to Next Installment' },
      { decision: 'Approved', status: 'Paid' },
      { decision: 'Approved', status: 'Awaiting Payment Choice' },
    ],
  );
});

test('advisor and coordinator can view all requests across all 6 settlement statuses and filter by studentId', async () => {
  for (const role of ['advisor', 'coordinator']) {
    const res = await request(app).get(ENDPOINT).set('x-role', role);
    assert.equal(res.status, 200, role);
    const statuses = res.body.data.requests.map((r) => r.currentStatus);
    assert.deepEqual(statuses, [
      'Refunded',
      'Cancelled',
      'Failed',
      'Deferred to Next Installment',
      'Paid',
      'Awaiting Payment Choice',
    ]);
  }

  const filtered = await request(app)
    .get(`${ENDPOINT}?studentId=46-10007`)
    .set('x-role', 'coordinator');
  assert.equal(filtered.status, 200);
  assert.equal(filtered.body.data.requests.length, 3);
  assert.ok(filtered.body.data.requests.every((r) => r.student.studentId === '46-10007'));
});

test('blocks unauthorized and forbidden roles (normal-student, administrator)', async () => {
  assert.equal((await request(app).get(ENDPOINT)).status, 401);
  for (const role of ['normal-student', 'administrator']) {
    const res = await request(app).get(ENDPOINT).set('x-role', role);
    assert.equal(res.status, 403, role);
  }
});
