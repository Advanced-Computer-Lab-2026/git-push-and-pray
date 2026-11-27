import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import dns from 'node:dns';
import mongoose from 'mongoose';
import request from 'supertest';
import app from '../src/app.js';
import { env } from '../src/config/env.js';
import ExtraHoursDeferredCharge from '../src/models/ExtraHoursDeferredCharge.js';
import ExtraHoursPayment from '../src/models/ExtraHoursPayment.js';

const oid = () => new mongoose.Types.ObjectId();
const ENDPOINT = '/api/extra-hours-requests/financial-records/export';
const LIST_ENDPOINT = '/api/extra-hours-requests/financial-records';
const ids = {
  studentUser: oid(),
  profile: oid(),
  advisor: oid(),
  coordinator: oid(),
  term: oid(),
  paidRequest: oid(),
  deferredRequest: oid(),
  paidPayment: oid(),
  failedPayment: oid(),
  deferredCharge: oid(),
};

const asRole = (role, req) => req.set('x-role', role);

before(async () => {
  assert.ok(env.mongoDbName.startsWith('guc_test_'), 'refusing to run outside a guc_test_ database');
  if (env.mongoDnsServers.length > 0) dns.setServers(env.mongoDnsServers);
  await mongoose.connect(env.mongoUri, { dbName: env.mongoDbName, serverSelectionTimeoutMS: 15000 });
  await mongoose.connection.dropDatabase();
  await Promise.all([ExtraHoursPayment.init(), ExtraHoursDeferredCharge.init()]);

  const db = mongoose.connection.db;
  await db.collection('users').insertMany([
    { _id: ids.studentUser, fullName: '=1+1', email: 'student@guc.edu.eg', role: 'advising-student' },
    { _id: ids.advisor, fullName: 'Test Advisor', email: 'advisor@guc.edu.eg', role: 'advisor' },
    { _id: ids.coordinator, fullName: 'Test Coordinator', email: 'coordinator@guc.edu.eg', role: 'coordinator' },
  ]);
  await db.collection('studentprofiles').insertOne({
    _id: ids.profile,
    user: ids.studentUser,
    studentId: '58-60001',
    studentType: 'Advising Student',
    major: 'Computer Science',
    currentSemester: 5,
  });
  await db.collection('academicterms').insertOne({
    _id: ids.term,
    academicYear: '2026/2027',
    season: 'Spring',
  });
  await db.collection('extrahoursrequests').insertMany([
    {
      _id: ids.paidRequest,
      student: ids.studentUser,
      studentProfile: ids.profile,
      studentId: '58-60001',
      advisor: ids.advisor,
      term: ids.term,
      courses: [],
      totalHours: 2,
      totalCost: 1600,
      currency: 'EGP',
      status: 'Paid',
      settlementOption: 'pay_now',
      settlementStatus: 'paid',
    },
    {
      _id: ids.deferredRequest,
      student: ids.studentUser,
      studentProfile: ids.profile,
      studentId: '58-60001',
      advisor: ids.advisor,
      term: ids.term,
      courses: [],
      totalHours: 3,
      totalCost: 2400,
      currency: 'EGP',
      status: 'Deferred to Next Installment',
      settlementOption: 'next_installment',
      settlementStatus: 'deferred',
    },
  ]);
  await db.collection('extrahourspayments').insertMany([
    {
      _id: ids.paidPayment,
      request: ids.paidRequest,
      student: ids.studentUser,
      studentProfile: ids.profile,
      method: 'wallet',
      amount: 1600,
      currency: 'EGP',
      status: 'paid',
      transactionReference: 'WLT-REQ127-001',
      paidAt: new Date('2026-10-12T10:00:00.000Z'),
    },
    {
      _id: ids.failedPayment,
      request: ids.paidRequest,
      student: ids.studentUser,
      studentProfile: ids.profile,
      method: 'gateway',
      amount: 1600,
      currency: 'EGP',
      status: 'failed',
      transactionReference: 'GTW-REQ127-002',
      cardLast4: '4242',
      paidAt: new Date('2026-10-10T10:00:00.000Z'),
    },
  ]);
  await db.collection('extrahoursdeferredcharges').insertOne({
    _id: ids.deferredCharge,
    request: ids.deferredRequest,
    student: ids.studentUser,
    studentProfile: ids.profile,
    term: ids.term,
    installmentLabel: 'Next University Installment (Spring 2026/2027)',
    amountDue: 2400,
    currency: 'EGP',
    status: 'outstanding',
    deferredChargeReference: 'DEF-REQ127-003',
    confirmedAt: new Date('2026-10-11T10:00:00.000Z'),
  });
});

after(async () => {
  if (env.mongoDbName.startsWith('guc_test_')) await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

test('Req 127: exports payment and deferred-charge records matching Req 99 search', async () => {
  const allForStudent = await asRole(
    'coordinator',
    request(app).get(ENDPOINT).query({ search: '58-60001' }),
  );
  assert.equal(allForStudent.status, 200, allForStudent.text);
  assert.match(allForStudent.headers['content-type'], /text\/csv/);
  assert.match(
    allForStudent.headers['content-disposition'],
    /^attachment; filename="extra-hours-financial-records-\d{4}-\d{2}-\d{2}\.csv"$/,
  );
  assert.ok(allForStudent.text.startsWith('\uFEFF'));
  assert.equal(allForStudent.text.split('\r\n').length, 4);
  assert.match(allForStudent.text, /"'=1\+1"/);
  assert.match(allForStudent.text, /"Pay Now".*"WLT-REQ127-001".*"Paid"/);
  assert.match(allForStudent.text, /"Add to Next University Installment".*"DEF-REQ127-003".*"Deferred to Next Installment"/);
  assert.doesNotMatch(allForStudent.text, /GTW-REQ127-002/);

  const byRequest = await asRole(
    'administrator',
    request(app).get(ENDPOINT).query({ search: ids.paidRequest.toString() }),
  );
  assert.equal(byRequest.status, 200, byRequest.text);
  assert.match(byRequest.text, /WLT-REQ127-001/);
  assert.doesNotMatch(byRequest.text, /GTW-REQ127-002/);
  assert.doesNotMatch(byRequest.text, /DEF-REQ127-003/);

  const byTransaction = await asRole(
    'coordinator',
    request(app).get(ENDPOINT).query({ search: 'GTW-REQ127-002' }),
  );
  assert.equal(byTransaction.status, 200, byTransaction.text);
  assert.match(byTransaction.text, /WLT-REQ127-001/);
  assert.doesNotMatch(byTransaction.text, /DEF-REQ127-003/);

  const byDeferredReference = await asRole(
    'administrator',
    request(app).get(ENDPOINT).query({ search: 'DEF-REQ127-003' }),
  );
  assert.equal(byDeferredReference.status, 200, byDeferredReference.text);
  assert.match(byDeferredReference.text, /DEF-REQ127-003/);
  assert.doesNotMatch(byDeferredReference.text, /WLT-REQ127-001/);
});

test('Req 127: applies Records tab date, settlement, and status filters to the export', async () => {
  const paidRecord = await asRole(
    'coordinator',
    request(app).get(ENDPOINT).query({
      search: '58-60001',
      from: '2026-10-12',
      to: '2026-10-12',
      settlementOption: 'pay_now',
      status: 'Paid',
    }),
  );
  assert.equal(paidRecord.status, 200, paidRecord.text);
  assert.match(paidRecord.text, /WLT-REQ127-001/);
  assert.doesNotMatch(paidRecord.text, /GTW-REQ127-002|DEF-REQ127-003/);

  const deferredRecord = await asRole(
    'administrator',
    request(app).get(ENDPOINT).query({
      from: '2026-10-11',
      to: '2026-10-11',
      settlementOption: 'next_installment',
      status: 'Deferred to Next Installment',
    }),
  );
  assert.equal(deferredRecord.status, 200, deferredRecord.text);
  assert.match(deferredRecord.text, /DEF-REQ127-003/);
  assert.doesNotMatch(deferredRecord.text, /WLT-REQ127-001|GTW-REQ127-002/);
});

test('Req 127: lists payment and deferred-charge records for Coordinators and Administrators', async () => {
  const response = await asRole('coordinator', request(app).get(LIST_ENDPOINT));

  assert.equal(response.status, 200, response.text);
  assert.equal(response.body.success, true);
  assert.equal(response.body.data.records.length, 3);
  assert.ok(response.body.data.records.some((record) => record.reference === 'WLT-REQ127-001'));
  assert.ok(response.body.data.records.some((record) => record.reference === 'GTW-REQ127-002'));
  assert.ok(response.body.data.records.some((record) => record.reference === 'DEF-REQ127-003'));
  assert.ok(response.body.data.records.every((record) => record.studentId === '58-60001'));
});

test('Req 127: validates search input and restricts export to Coordinators and Administrators', async () => {
  assert.equal((await asRole('coordinator', request(app).get(ENDPOINT).query({ search: 'x'.repeat(121) }))).status, 400);
  assert.equal((await asRole('coordinator', request(app).get(ENDPOINT).query({ from: '2026-02-30' }))).status, 400);
  assert.equal((await request(app).get(ENDPOINT)).status, 401);

  for (const role of ['advisor', 'normal-student', 'advising-student']) {
    assert.equal((await asRole(role, request(app).get(ENDPOINT))).status, 403, role);
    assert.equal((await asRole(role, request(app).get(LIST_ENDPOINT))).status, 403, role);
  }
  assert.equal((await request(app).get(LIST_ENDPOINT)).status, 401);
});
