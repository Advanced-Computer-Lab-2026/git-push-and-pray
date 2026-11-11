// Req 90: An Advising Student chooses to pay an approved extra-hours request now
// or add its amount to their next university installment.
// The request remains Awaiting Payment Choice until one option is confirmed.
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
const otherStudentId = oid();
const ids = {
  awaiting: oid(),
  deferred: oid(),
  pending: oid(),
  otherStudent: oid(),
};

const item = (code, creditHours, isRepeated) => ({
  course: oid(),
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
  await db.collection('users').insertMany([
    { _id: advisorId, fullName: 'Advisor One', email: 'advisor.one@guc.edu.eg', role: 'advisor' },
    { _id: coordinatorId, fullName: 'Coord One', email: 'coord.one@guc.edu.eg', role: 'coordinator' },
  ]);
  await db.collection('academicterms').insertOne({
    _id: termId,
    academicYear: '2026/2027',
    season: 'Spring',
  });

  const student = new mongoose.Types.ObjectId(STUDENT_ID);
  await db.collection('extrahoursrequests').insertMany([
    {
      _id: ids.awaiting,
      student,
      studentProfile: oid(),
      advisor: advisorId,
      term: termId,
      currency: 'EGP',
      courses: [item('CSEN 401', 2, true)],
      totalHours: 2,
      totalCost: 2000,
      coordinatorDecision: 'approved',
      decidedBy: coordinatorId,
      decidedAt: new Date('2026-10-05T10:00:00Z'),
      status: 'Awaiting Payment Choice',
      settlementOption: null,
      settlementStatus: 'unsettled',
      createdAt: new Date('2026-10-01T10:00:00Z'),
    },
    {
      _id: ids.deferred,
      student,
      studentProfile: oid(),
      advisor: advisorId,
      term: termId,
      currency: 'EGP',
      courses: [item('HUMA 101', 2, false)],
      totalHours: 2,
      totalCost: 1600,
      coordinatorDecision: 'approved',
      decidedBy: coordinatorId,
      decidedAt: new Date('2026-09-01T10:00:00Z'),
      status: 'Deferred to Next Installment',
      settlementOption: 'next_installment',
      settlementStatus: 'deferred',
      createdAt: new Date('2026-08-25T10:00:00Z'),
    },
    {
      _id: ids.pending,
      student,
      studentProfile: oid(),
      advisor: advisorId,
      term: termId,
      currency: 'EGP',
      courses: [item('CSEN 501', 3, false)],
      totalHours: 3,
      totalCost: 2400,
      coordinatorDecision: 'pending',
      status: 'Pending Approval',
      settlementOption: null,
      settlementStatus: 'unsettled',
      createdAt: new Date('2026-10-01T10:00:00Z'),
    },
    {
      _id: ids.otherStudent,
      student: otherStudentId,
      studentProfile: oid(),
      advisor: advisorId,
      term: termId,
      currency: 'EGP',
      courses: [item('CSEN 601', 3, false)],
      totalHours: 3,
      totalCost: 2400,
      coordinatorDecision: 'approved',
      decidedBy: coordinatorId,
      decidedAt: new Date('2026-10-05T10:00:00Z'),
      status: 'Awaiting Payment Choice',
      settlementOption: null,
      settlementStatus: 'unsettled',
      createdAt: new Date('2026-10-01T10:00:00Z'),
    },
  ]);
});

after(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

test('selects pay_now and keeps status Awaiting Payment Choice until payment is confirmed', async () => {
  const res = await asStudent(
    request(app)
      .patch(`${BASE}/${ids.awaiting}/payment-choice`)
      .send({ settlementOption: 'pay_now' }),
  );
  assert.equal(res.status, 200);
  assert.equal(res.body.data.request.settlementOption, 'pay_now');
  assert.equal(res.body.data.request.status, 'Awaiting Payment Choice');
  assert.equal(res.body.data.request.settlementStatus, 'unsettled');
});

test('can switch choice to next_installment while still Awaiting Payment Choice', async () => {
  const res = await asStudent(
    request(app)
      .patch(`${BASE}/${ids.awaiting}/payment-choice`)
      .send({ settlementOption: 'next_installment' }),
  );
  assert.equal(res.status, 200);
  assert.equal(res.body.data.request.settlementOption, 'next_installment');
  assert.equal(res.body.data.request.status, 'Awaiting Payment Choice');
});

test('rejects invalid settlement options with 400', async () => {
  const res = await asStudent(
    request(app)
      .patch(`${BASE}/${ids.awaiting}/payment-choice`)
      .send({ settlementOption: 'invalid_option' }),
  );
  assert.equal(res.status, 400);
});

test('rejects choosing a payment option when request is already settled (409)', async () => {
  const res = await asStudent(
    request(app)
      .patch(`${BASE}/${ids.deferred}/payment-choice`)
      .send({ settlementOption: 'pay_now' }),
  );
  assert.equal(res.status, 409);
});

test('returns 404 for unapproved or another student request', async () => {
  for (const id of [ids.pending, ids.otherStudent]) {
    const res = await asStudent(
      request(app)
        .patch(`${BASE}/${id}/payment-choice`)
        .send({ settlementOption: 'pay_now' }),
    );
    assert.equal(res.status, 404);
  }
});

test('restricts endpoint to advising-student role', async () => {
  const unauth = await request(app)
    .patch(`${BASE}/${ids.awaiting}/payment-choice`)
    .send({ settlementOption: 'pay_now' });
  assert.equal(unauth.status, 401);

  for (const role of ['normal-student', 'advisor', 'coordinator', 'administrator']) {
    const res = await request(app)
      .patch(`${BASE}/${ids.awaiting}/payment-choice`)
      .set('x-role', role)
      .send({ settlementOption: 'pay_now' });
    assert.equal(res.status, 403, role);
  }
});
