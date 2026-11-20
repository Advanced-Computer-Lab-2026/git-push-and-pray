// Req 92: An Advising Student confirms that the approved extra-hours amount will be added
// to their next university installment.
// - Confirmation creates an outstanding deferred charge linked to the next installment.
// - Immediately activates the approved hours and courses.
// - The amount must NOT also be charged to the wallet or gateway.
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
const walletId = oid();

const ids = {
  awaitingReq: oid(),
  alreadyDeferredReq: oid(),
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

  await db.collection('wallets').insertOne({
    _id: walletId,
    student,
    balance: 5000,
    currency: 'EGP',
  });

  await db.collection('extrahoursrequests').insertMany([
    {
      _id: ids.awaitingReq,
      student,
      studentProfile: profileId,
      advisor: advisorId,
      term: termId,
      currency: 'EGP',
      courses: [item(courseId, 'CSEN 401', 3, false)],
      totalHours: 3,
      totalCost: 2400,
      standardAllowance: 18,
      coordinatorDecision: 'approved',
      decidedBy: coordinatorId,
      decidedAt: new Date('2026-10-05T10:00:00Z'),
      status: 'Awaiting Payment Choice',
      settlementOption: 'next_installment',
      settlementStatus: 'unsettled',
      createdAt: new Date('2026-10-01T10:00:00Z'),
    },
    {
      _id: ids.alreadyDeferredReq,
      student,
      studentProfile: profileId,
      advisor: advisorId,
      term: termId,
      currency: 'EGP',
      courses: [item(courseId, 'HUMA 101', 2, false)],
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
  ]);
});

after(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

test('requires explicit confirmation (confirmed: true) before deferring', async () => {
  const res = await asStudent(
    request(app)
      .post(`${BASE}/${ids.awaitingReq}/confirm-installment`)
      .send({ confirmed: false }),
  );
  assert.equal(res.status, 400);
});

test('creates an outstanding deferred charge, activates hours and courses, and does NOT charge wallet or gateway', async () => {
  const res = await asStudent(
    request(app)
      .post(`${BASE}/${ids.awaitingReq}/confirm-installment`)
      .send({ confirmed: true }),
  );

  assert.equal(res.status, 200);
  assert.equal(res.body.data.request.status, 'Deferred to Next Installment');
  assert.equal(res.body.data.request.settlementOption, 'next_installment');
  assert.equal(res.body.data.request.settlementStatus, 'deferred');

  assert.equal(res.body.data.deferredCharge.amountDue, 2400);
  assert.equal(res.body.data.deferredCharge.status, 'outstanding');
  assert.match(res.body.data.deferredCharge.installmentLabel, /Next University Installment/i);
  assert.match(res.body.data.deferredCharge.deferredChargeReference, /^DEF-/);
  assert.equal(res.body.data.activation.approvedCreditHourLimit, 21);

  const db = mongoose.connection.db;

  // Verify deferred charge stored in DB
  const savedCharge = await db.collection('extrahoursdeferredcharges').findOne({ request: ids.awaitingReq });
  assert.ok(savedCharge);
  assert.equal(savedCharge.amountDue, 2400);
  assert.equal(savedCharge.status, 'outstanding');

  // Verify wallet was NOT debited and no gateway payment was created
  const wallet = await db.collection('wallets').findOne({ _id: walletId });
  assert.equal(wallet.balance, 5000);
  const walletTxCount = await db.collection('wallettransactions').countDocuments({});
  assert.equal(walletTxCount, 0);
  const paymentCount = await db.collection('extrahourspayments').countDocuments({});
  assert.equal(paymentCount, 0);

  // Verify hours & courses were activated on student profile and schedule
  const profile = await db.collection('studentprofiles').findOne({ _id: profileId });
  assert.equal(profile.approvedCreditHourLimit, 21);
  const schedule = await db.collection('schedules').findOne({ student: profileId });
  assert.equal(schedule.entries.length, 1);
  assert.equal(String(schedule.entries[0].courseOffering), String(offeringId));
});

test('rejects deferring an already-settled request (409)', async () => {
  const res = await asStudent(
    request(app)
      .post(`${BASE}/${ids.alreadyDeferredReq}/confirm-installment`)
      .send({ confirmed: true }),
  );
  assert.equal(res.status, 409);
});
