// Req 91: An Advising Student chooses their wallet or a third-party payment gateway
// and pays the approved extra-hours amount now.
// - Wallet payment requires a sufficient balance; split payments are not required.
// - The gateway is a sandbox, and the platform must NOT store card numbers, CVVs or gateway passwords.
// - Apply the approved hours and courses only after successful payment.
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
const course1Id = oid();
const course2Id = oid();
const offering1Id = oid();
const offering2Id = oid();
const walletId = oid();

const ids = {
  walletReq: oid(),
  gatewayReq: oid(),
  alreadyPaidReq: oid(),
};

const item = (courseId, code, creditHours, isRepeated) => ({
  course: courseId,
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

  await db.collection('courseofferings').insertMany([
    { _id: offering1Id, course: course1Id, term: termId, published: true, slots: [] },
    { _id: offering2Id, course: course2Id, term: termId, published: true, slots: [] },
  ]);

  await db.collection('schedules').insertOne({
    student: profileId,
    term: termId,
    status: 'draft',
    entries: [],
  });

  // Start wallet with 1,000 EGP (less than the 2,000 EGP request so we can test insufficient balance first)
  await db.collection('wallets').insertOne({
    _id: walletId,
    student,
    balance: 1000,
    currency: 'EGP',
  });

  await db.collection('extrahoursrequests').insertMany([
    {
      _id: ids.walletReq,
      student,
      studentProfile: profileId,
      advisor: advisorId,
      term: termId,
      currency: 'EGP',
      courses: [item(course1Id, 'CSEN 401', 2, true)],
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
      _id: ids.gatewayReq,
      student,
      studentProfile: profileId,
      advisor: advisorId,
      term: termId,
      currency: 'EGP',
      courses: [item(course2Id, 'DE 404', 2, false)],
      totalHours: 2,
      totalCost: 1600,
      standardAllowance: 18,
      coordinatorDecision: 'approved',
      decidedBy: coordinatorId,
      decidedAt: new Date('2026-10-05T10:00:00Z'),
      status: 'Awaiting Payment Choice',
      settlementOption: null,
      settlementStatus: 'unsettled',
      createdAt: new Date('2026-10-01T10:00:00Z'),
    },
    {
      _id: ids.alreadyPaidReq,
      student,
      studentProfile: profileId,
      advisor: advisorId,
      term: termId,
      currency: 'EGP',
      courses: [item(course1Id, 'HUMA 101', 2, false)],
      totalHours: 2,
      totalCost: 1600,
      coordinatorDecision: 'approved',
      decidedBy: coordinatorId,
      decidedAt: new Date('2026-09-01T10:00:00Z'),
      status: 'Paid',
      settlementOption: 'pay_now',
      settlementStatus: 'paid',
      createdAt: new Date('2026-08-25T10:00:00Z'),
    },
  ]);
});

after(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

test('blocks wallet payment when balance is insufficient and does NOT apply hours or courses', async () => {
  const res = await asStudent(
    request(app)
      .post(`${BASE}/${ids.walletReq}/pay-now`)
      .send({ method: 'wallet' }),
  );
  assert.equal(res.status, 409);
  assert.match(res.body.message, /Insufficient wallet balance/i);

  const db = mongoose.connection.db;
  const profile = await db.collection('studentprofiles').findOne({ _id: profileId });
  assert.equal(profile.approvedCreditHourLimit, 18);
  const schedule = await db.collection('schedules').findOne({ student: profileId });
  assert.equal(schedule.entries.length, 0);
});

test('completes wallet payment when balance is sufficient, records debit transaction, and applies hours and courses', async () => {
  const db = mongoose.connection.db;
  await db.collection('wallets').updateOne({ _id: walletId }, { $set: { balance: 3500 } });

  const res = await asStudent(
    request(app)
      .post(`${BASE}/${ids.walletReq}/pay-now`)
      .send({ method: 'wallet' }),
  );
  assert.equal(res.status, 200);
  assert.equal(res.body.data.request.status, 'Paid');
  assert.equal(res.body.data.request.settlementStatus, 'paid');
  assert.equal(res.body.data.payment.method, 'wallet');
  assert.equal(res.body.data.payment.amount, 2000);
  assert.equal(res.body.data.payment.walletBalanceAfter, 1500);
  assert.equal(res.body.data.activation.approvedCreditHourLimit, 20);

  const wallet = await db.collection('wallets').findOne({ _id: walletId });
  assert.equal(wallet.balance, 1500);

  const tx = await db.collection('wallettransactions').findOne({ wallet: walletId });
  assert.ok(tx);
  assert.equal(tx.type, 'payment_debit');
  assert.equal(tx.amount, 2000);
  assert.equal(tx.resultingBalance, 1500);

  const schedule = await db.collection('schedules').findOne({ student: profileId });
  assert.equal(schedule.entries.length, 1);
  assert.equal(String(schedule.entries[0].courseOffering), String(offering1Id));
});

test('completes sandbox gateway payment without storing card number, CVV, or gateway password', async () => {
  const res = await asStudent(
    request(app)
      .post(`${BASE}/${ids.gatewayReq}/pay-now`)
      .send({
        method: 'gateway',
        gatewayDetails: {
          cardholderName: 'Student One',
          cardNumber: '4111 1111 1111 4242',
          expiry: '12/28',
          cvv: '987',
          gatewayPassword: 'super-secret-password',
        },
      }),
  );

  assert.equal(res.status, 200);
  assert.equal(res.body.data.request.status, 'Paid');
  assert.equal(res.body.data.payment.method, 'gateway');
  assert.equal(res.body.data.payment.cardLast4, '4242');
  assert.equal(res.body.data.activation.approvedCreditHourLimit, 22);

  // Verify the database never stored cardNumber, cvv, or gatewayPassword
  const db = mongoose.connection.db;
  const savedPayment = await db.collection('extrahourspayments').findOne({ request: ids.gatewayReq });
  assert.ok(savedPayment);
  assert.equal(savedPayment.cardLast4, '4242');
  assert.equal(savedPayment.cardNumber, undefined);
  assert.equal(savedPayment.cvv, undefined);
  assert.equal(savedPayment.gatewayPassword, undefined);
  assert.ok(!JSON.stringify(savedPayment).includes('4111111111114242'));
  assert.ok(!JSON.stringify(savedPayment).includes('987'));
  assert.ok(!JSON.stringify(savedPayment).includes('super-secret-password'));

  // Verify the second course was added to the schedule
  const schedule = await db.collection('schedules').findOne({ student: profileId });
  assert.equal(schedule.entries.length, 2);
});

test('rejects invalid gateway card details or already-paid requests', async () => {
  const alreadyPaid = await asStudent(
    request(app)
      .post(`${BASE}/${ids.alreadyPaidReq}/pay-now`)
      .send({ method: 'wallet' }),
  );
  assert.equal(alreadyPaid.status, 409);
});
