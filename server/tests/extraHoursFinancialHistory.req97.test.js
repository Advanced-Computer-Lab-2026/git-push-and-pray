// Req 97: An Advising Student views their extra-hours payment and deferred-charge history
// including each record's settlement option and status.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import dns from 'node:dns';
import mongoose from 'mongoose';
import request from 'supertest';
import app from '../src/app.js';
import { env } from '../src/config/env.js';

const oid = () => new mongoose.Types.ObjectId();
const ENDPOINT = '/api/extra-hours-requests/financial-history';
const STUDENT_ID = '64f000000000000000000001';
const asStudent = (req) => req.set('x-role', 'advising-student');

const advisorId = oid();
const coordinatorId = oid();
const termId = oid();
const profileId = oid();
const otherStudentId = oid();
const req1Id = oid();
const req2Id = oid();

before(async () => {
  assert.ok(env.mongoDbName.startsWith('guc_test_'), 'refusing to run outside a guc_test_ database');
  if (env.mongoDnsServers.length > 0) dns.setServers(env.mongoDnsServers);
  await mongoose.connect(env.mongoUri, { dbName: env.mongoDbName, serverSelectionTimeoutMS: 15000 });
  await mongoose.connection.dropDatabase();

  const db = mongoose.connection.db;
  const student = new mongoose.Types.ObjectId(STUDENT_ID);

  await db.collection('academicterms').insertOne({
    _id: termId,
    academicYear: '2026/2027',
    season: 'Spring',
  });

  await db.collection('extrahoursrequests').insertMany([
    {
      _id: req1Id,
      student,
      studentProfile: profileId,
      advisor: advisorId,
      term: termId,
      currency: 'EGP',
      courses: [{ code: 'MNGT 601', name: 'Introduction to Management', creditHours: 2, isRepeated: false, pricePerHour: 800, subtotal: 1600 }],
      totalHours: 2,
      totalCost: 1600,
      coordinatorDecision: 'approved',
      decidedBy: coordinatorId,
      status: 'Paid',
      settlementOption: 'pay_now',
      settlementStatus: 'paid',
    },
    {
      _id: req2Id,
      student,
      studentProfile: profileId,
      advisor: advisorId,
      term: termId,
      currency: 'EGP',
      courses: [{ code: 'AS 102', name: 'Academic Skills', creditHours: 2, isRepeated: false, pricePerHour: 800, subtotal: 1600 }],
      totalHours: 2,
      totalCost: 1600,
      coordinatorDecision: 'approved',
      decidedBy: coordinatorId,
      status: 'Deferred to Next Installment',
      settlementOption: 'next_installment',
      settlementStatus: 'deferred',
    },
  ]);

  await db.collection('extrahourspayments').insertMany([
    {
      request: req1Id,
      student,
      studentProfile: profileId,
      method: 'wallet',
      amount: 1600,
      currency: 'EGP',
      status: 'paid',
      transactionReference: 'WLT-HIST-001',
      cardLast4: null,
      paidAt: new Date('2026-10-12T10:00:00Z'),
    },
    {
      request: req1Id,
      student,
      studentProfile: profileId,
      method: 'gateway',
      amount: 1600,
      currency: 'EGP',
      status: 'failed',
      transactionReference: 'GTW-FAIL-002',
      cardLast4: '4242',
      paidAt: new Date('2026-10-10T10:00:00Z'),
    },
    {
      request: oid(),
      student: otherStudentId,
      studentProfile: oid(),
      method: 'wallet',
      amount: 3000,
      currency: 'EGP',
      status: 'paid',
      transactionReference: 'OTHER-STUDENT-999',
      paidAt: new Date('2026-10-15T10:00:00Z'),
    },
  ]);

  await db.collection('extrahoursdeferredcharges').insertOne({
    request: req2Id,
    student,
    studentProfile: profileId,
    term: termId,
    installmentLabel: 'Next University Installment (Spring 2026/2027)',
    amountDue: 1600,
    currency: 'EGP',
    status: 'outstanding',
    deferredChargeReference: 'DEF-HIST-003',
    confirmedAt: new Date('2026-10-11T10:00:00Z'),
  });
});

after(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

test('returns student payment and deferred-charge history with settlement option and status sorted newest first', async () => {
  const res = await asStudent(request(app).get(ENDPOINT));
  assert.equal(res.status, 200);
  const { records } = res.body.data;
  assert.equal(records.length, 3);

  assert.deepEqual(
    records.map((r) => ({
      ref: r.reference,
      type: r.recordType,
      option: r.settlementOption,
      optionLabel: r.settlementOptionLabel,
      status: r.status,
    })),
    [
      {
        ref: 'WLT-HIST-001',
        type: 'payment',
        option: 'pay_now',
        optionLabel: 'Pay Now',
        status: 'Paid',
      },
      {
        ref: 'DEF-HIST-003',
        type: 'deferred_charge',
        option: 'next_installment',
        optionLabel: 'Add to Next University Installment',
        status: 'Deferred to Next Installment',
      },
      {
        ref: 'GTW-FAIL-002',
        type: 'payment',
        option: 'pay_now',
        optionLabel: 'Pay Now',
        status: 'Failed',
      },
    ],
  );
});

test('restricts endpoint to advising-student role', async () => {
  assert.equal((await request(app).get(ENDPOINT)).status, 401);
  for (const role of ['normal-student', 'advisor', 'coordinator', 'administrator']) {
    const res = await request(app).get(ENDPOINT).set('x-role', role);
    assert.equal(res.status, 403, role);
  }
});
