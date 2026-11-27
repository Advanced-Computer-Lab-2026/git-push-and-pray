// Req 102: Coordinator / Administrator refunds a paid extra-hours charge or cancels
// an unpaid deferred charge for an eligible cancelled request.
// - A paid amount is refunded to the student's wallet and cannot be refunded twice.
// - An unpaid deferred charge is removed from the next installment without crediting the wallet.
// - In both cases, revoke the related extra hours and unapplied schedule additions and retain the reversal history.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import dns from 'node:dns';
import mongoose from 'mongoose';
import request from 'supertest';
import app from '../src/app.js';
import { env } from '../src/config/env.js';
import { createMockToken } from '../src/middleware/authMiddleware.js';

const oid = () => new mongoose.Types.ObjectId();
const LIST_ENDPOINT = '/api/extra-hours-requests/reversals';
const refundEndpoint = (id) => `/api/extra-hours-requests/reversals/payments/${id}/refund`;
const cancelEndpoint = (id) => `/api/extra-hours-requests/reversals/deferred/${id}/cancel`;
const submitEndpoint = (id) => `/api/extra-hours-requests/reversals/requests/${id}`;
const studentToken = (id) => `Bearer ${createMockToken({ _id: id, role: 'advising-student', accountStatus: 'active' })}`;

const student1Id = oid();
const profile1Id = oid();
const wallet1Id = oid();
const student2Id = oid();
const profile2Id = oid();
const wallet2Id = oid();
const advisorId = oid();
const coordinatorId = oid();
const termId = oid();
const otherTermId = oid();
const course1Id = oid();
const offering1Id = oid();
const course2Id = oid();
const offering2Id = oid();

const reqPaidId = oid();
const paymentId = oid();
const reqDeferredId = oid();
const deferredId = oid();

before(async () => {
  assert.ok(env.mongoDbName.startsWith('guc_test_'), 'refusing to run outside a guc_test_ database');
  if (env.mongoDnsServers.length > 0) dns.setServers(env.mongoDnsServers);
  await mongoose.connect(env.mongoUri, { dbName: env.mongoDbName, serverSelectionTimeoutMS: 15000 });
  await mongoose.connection.dropDatabase();

  const db = mongoose.connection.db;

  await db.collection('users').insertMany([
    { _id: student1Id, fullName: 'Farida Nasser', email: 'farida.nasser@student.guc.edu.eg', role: 'advising-student' },
    { _id: student2Id, fullName: 'Hassan Mahmoud', email: 'hassan.mahmoud@student.guc.edu.eg', role: 'advising-student' },
    { _id: advisorId, fullName: 'Mona Adel', email: 'seed.advisor1@guc.edu.eg', role: 'advisor' },
    { _id: coordinatorId, fullName: 'Seed Coordinator', email: 'seed.coordinator@guc.edu.eg', role: 'coordinator', accountStatus: 'active' },
  ]);

  await db.collection('studentprofiles').insertMany([
    {
      _id: profile1Id,
      user: student1Id,
      studentId: '49-10010',
      major: 'CSEN',
      currentSemester: 7,
      approvedCreditHourLimit: 24,
    },
    {
      _id: profile2Id,
      user: student2Id,
      studentId: '46-10007',
      major: 'DMET',
      currentSemester: 8,
      approvedCreditHourLimit: 24,
    },
  ]);

  await db.collection('wallets').insertMany([
    { _id: wallet1Id, student: student1Id, balance: 1000, currency: 'EGP' },
    { _id: wallet2Id, student: student2Id, balance: 500, currency: 'EGP' },
  ]);

  await db.collection('academicterms').insertOne({
    _id: termId,
    academicYear: '2026/2027',
    season: 'Spring',
  });

  await db.collection('courses').insertMany([
    { _id: course1Id, code: 'CSEN 602', codeKey: 'CSEN602', name: 'Operating Systems', creditHours: 2 },
    { _id: course2Id, code: 'DMET 501', codeKey: 'DMET501', name: 'Media Engineering', creditHours: 2 },
  ]);

  await db.collection('courseofferings').insertMany([
    { _id: offering1Id, course: course1Id, term: termId, published: true, slots: [] },
    { _id: offering2Id, course: course2Id, term: termId, published: true, slots: [] },
  ]);

  await db.collection('schedules').insertMany([
    {
      student: profile1Id,
      term: termId,
      status: 'Draft',
      entries: [
        { courseOffering: offering1Id, course: course1Id, extraHoursRequest: reqPaidId, assignedSlots: [] },
        { courseOffering: offering2Id, course: course2Id, assignedSlots: [] },
      ],
    },
    {
      student: profile2Id,
      term: termId,
      status: 'Draft',
      entries: [{ courseOffering: offering2Id, course: course2Id, extraHoursRequest: reqDeferredId, assignedSlots: [] }],
    },
    {
      student: profile1Id,
      term: otherTermId,
      status: 'draft',
      updatedAt: new Date(),
      entries: [{ courseOffering: offering1Id, course: course1Id, assignedSlots: [] }],
    },
  ]);

  await db.collection('studentschedules').insertMany([
    {
      student: student1Id,
      studentProfile: profile1Id,
      termId,
      status: 'Draft',
      courses: [{ courseCode: 'CSEN 602', courseName: 'Operating Systems', creditHours: 2, extraHoursRequest: reqPaidId, slots: [] }],
    },
    {
      student: student2Id,
      studentProfile: profile2Id,
      termId,
      status: 'Draft',
      courses: [{ courseCode: 'DMET 501', courseName: 'Media Engineering', creditHours: 2, extraHoursRequest: reqDeferredId, slots: [] }],
    },
  ]);

  await db.collection('extrahoursrequests').insertMany([
    {
      _id: reqPaidId,
      student: student1Id,
      studentProfile: profile1Id,
      advisor: advisorId,
      term: termId,
      currency: 'EGP',
      standardAllowance: 22,
      courses: [
        {
          course: course1Id,
          code: 'CSEN 602',
          name: 'Operating Systems',
          creditHours: 2,
          isRepeated: false,
          pricePerHour: 800,
          subtotal: 1600,
        },
      ],
      totalHours: 2,
      totalCost: 1600,
      coordinatorDecision: 'approved',
      decidedBy: coordinatorId,
      status: 'Paid',
      settlementOption: 'pay_now',
      settlementStatus: 'paid',
      reversalHistory: [],
    },
    {
      _id: reqDeferredId,
      student: student2Id,
      studentProfile: profile2Id,
      advisor: advisorId,
      term: termId,
      currency: 'EGP',
      standardAllowance: 22,
      courses: [
        {
          course: course2Id,
          code: 'DMET 501',
          name: 'Media Engineering',
          creditHours: 2,
          isRepeated: false,
          pricePerHour: 800,
          subtotal: 1600,
        },
      ],
      totalHours: 2,
      totalCost: 1600,
      coordinatorDecision: 'approved',
      decidedBy: coordinatorId,
      status: 'Deferred to Next Installment',
      settlementOption: 'next_installment',
      settlementStatus: 'deferred',
      reversalHistory: [],
    },
  ]);

  await db.collection('extrahourspayments').insertOne({
    _id: paymentId,
    request: reqPaidId,
    student: student1Id,
    studentProfile: profile1Id,
    method: 'gateway',
    amount: 1600,
    currency: 'EGP',
    status: 'paid',
    transactionReference: 'GTW-REV-001',
    cardLast4: '4242',
    paidAt: new Date('2026-10-10T10:00:00Z'),
  });

  await db.collection('extrahoursdeferredcharges').insertOne({
    _id: deferredId,
    request: reqDeferredId,
    student: student2Id,
    studentProfile: profile2Id,
    term: termId,
    installmentLabel: 'Next University Installment (Spring 2026/2027)',
    amountDue: 1600,
    currency: 'EGP',
    status: 'outstanding',
    deferredChargeReference: 'DEF-REV-002',
    confirmedAt: new Date('2026-10-11T10:00:00Z'),
  });
});

after(async () => {
  if (mongoose.connection.readyState === 1) await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

test('only the charge owner can request a reversal and active Coordinators are notified once', async () => {
  const premature = await request(app).post(refundEndpoint(paymentId)).set('x-role', 'coordinator').send({});
  assert.equal(premature.status, 409);

  const wrongStudent = await request(app).post(submitEndpoint(reqPaidId))
    .set('Authorization', studentToken(student2Id)).send({ reason: 'Cancel this charge.' });
  assert.equal(wrongStudent.status, 404);

  const submit = (id, student, reason) => request(app).post(submitEndpoint(id))
    .set('Authorization', studentToken(student)).send({ reason });
  assert.equal((await submit(reqPaidId, student1Id, '   ')).status, 400);
  const submitted = await submit(reqPaidId, student1Id, 'Course dropped before registration closed.');
  assert.equal(submitted.status, 201);
  assert.equal(submitted.body.data.reversalRequest.status, 'Pending');
  assert.equal((await submit(reqPaidId, student1Id, 'Duplicate request.')).status, 409);
  assert.equal((await submit(reqDeferredId, student2Id, 'Cancel the deferred charge.')).status, 201);

  const notifications = await mongoose.connection.db.collection('notifications').find({
    eventType: 'coordinator_financial_reversal_submitted',
    recipient: coordinatorId,
    'metadata.requestId': String(reqPaidId),
  }).toArray();
  assert.equal(notifications.length, 1);
  assert.equal(notifications[0].link, `/extra-hours-hub?tab=reversals&requestId=${reqPaidId}`);
  const queue = await request(app).get(LIST_ENDPOINT).set('x-role', 'coordinator');
  assert.equal(queue.status, 200);
  assert.equal(queue.body.data.records.find((record) => record.id === String(paymentId)).canRefund, true);
});

test('coordinator refunds a paid extra-hours charge to student wallet, revokes hours & schedule additions, retains reversal history, and blocks double refund', async () => {
  const res = await request(app)
    .post(refundEndpoint(paymentId))
    .set('x-role', 'coordinator')
    .send({ reason: 'Course dropped within cancellation period.' });

  assert.equal(res.status, 200);
  assert.equal(res.body.data.action, 'refund_paid_charge');
  assert.equal(res.body.data.payment.status, 'Refunded');
  assert.equal(res.body.data.walletCredit.creditedAmount, 1600);
  assert.equal(res.body.data.walletCredit.resultingBalance, 2600);
  assert.equal(res.body.data.revocation.revokedHours, 2);
  assert.deepEqual(res.body.data.revocation.revokedCourses, ['CSEN 602']);
  assert.equal(res.body.data.revocation.approvedCreditHourLimitAfter, 22);

  // Verify DB state: wallet credited, refund_credit transaction created, schedule additions revoked, reversalHistory retained
  const db = mongoose.connection.db;
  const wallet = await db.collection('wallets').findOne({ _id: wallet1Id });
  assert.equal(wallet.balance, 2600);

  const tx = await db.collection('wallettransactions').findOne({ relatedPayment: 'GTW-REV-001' });
  assert.ok(tx);
  assert.equal(tx.type, 'refund_credit');
  assert.equal(tx.amount, 1600);
  assert.equal(tx.resultingBalance, 2600);

  const schedule = await db.collection('schedules').findOne({ student: profile1Id, term: termId });
  assert.deepEqual(schedule.entries.map((entry) => String(entry.course)), [String(course2Id)]);
  assert.equal(schedule.selectedCreditHours, 2);
  assert.equal((await db.collection('schedules').findOne({ student: profile1Id, term: otherTermId })).entries.length, 1);

  const studentSchedule = await db.collection('studentschedules').findOne({ studentProfile: profile1Id });
  assert.equal(studentSchedule.courses.length, 0);

  const updatedReq = await db.collection('extrahoursrequests').findOne({ _id: reqPaidId });
  assert.equal(updatedReq.status, 'Refunded');
  assert.equal(updatedReq.reversalRequest.status, 'Completed');
  assert.equal(updatedReq.reversalHistory.length, 1);
  assert.equal(updatedReq.reversalHistory[0].action, 'refund_paid_charge');
  assert.equal(updatedReq.reversalHistory[0].walletCredited, true);

  // Cannot be refunded twice
  const secondRefund = await request(app)
    .post(refundEndpoint(paymentId))
    .set('x-role', 'coordinator');
  assert.equal(secondRefund.status, 409);
  assert.match(secondRefund.body.message, /cannot be refunded twice/i);
});

test('administrator cancels an unpaid deferred charge without crediting wallet, revokes hours & schedule additions, and retains reversal history', async () => {
  const res = await request(app)
    .post(cancelEndpoint(deferredId))
    .set('x-role', 'administrator')
    .send({ reason: 'Cancelled deferred extra-hours request.' });

  assert.equal(res.status, 200);
  assert.equal(res.body.data.action, 'cancel_deferred_charge');
  assert.equal(res.body.data.deferredCharge.status, 'Cancelled');
  assert.equal(res.body.data.walletCredit, null);
  assert.equal(res.body.data.revocation.revokedHours, 2);
  assert.deepEqual(res.body.data.revocation.revokedCourses, ['DMET 501']);
  assert.equal(res.body.data.revocation.approvedCreditHourLimitAfter, 22);

  // Verify DB state: wallet NOT credited, no wallet transaction created, schedule additions revoked, reversalHistory retained
  const db = mongoose.connection.db;
  const wallet = await db.collection('wallets').findOne({ _id: wallet2Id });
  assert.equal(wallet.balance, 500);

  const txCount = await db.collection('wallettransactions').countDocuments({ student: student2Id });
  assert.equal(txCount, 0);

  const schedule = await db.collection('schedules').findOne({ student: profile2Id });
  assert.equal(schedule.entries.length, 0);

  const studentSchedule = await db.collection('studentschedules').findOne({ studentProfile: profile2Id });
  assert.equal(studentSchedule.courses.length, 0);

  const updatedReq = await db.collection('extrahoursrequests').findOne({ _id: reqDeferredId });
  assert.equal(updatedReq.status, 'Cancelled');
  assert.equal(updatedReq.reversalHistory.length, 1);
  assert.equal(updatedReq.reversalHistory[0].action, 'cancel_deferred_charge');
  assert.equal(updatedReq.reversalHistory[0].walletCredited, false);

  // Cannot cancel twice
  const secondCancel = await request(app)
    .post(cancelEndpoint(deferredId))
    .set('x-role', 'administrator');
  assert.equal(secondCancel.status, 409);
});

test('restricts reversal endpoints to coordinator and administrator roles', async () => {
  assert.equal((await request(app).get(LIST_ENDPOINT)).status, 401);
  for (const role of ['normal-student', 'advising-student', 'advisor']) {
    const res = await request(app).get(LIST_ENDPOINT).set('x-role', role);
    assert.equal(res.status, 403, role);
  }
});
