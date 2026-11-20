// Req 94: An Advising Student views and downloads a payment receipt or deferred-payment confirmation.
// - A paid receipt includes the payment method and transaction reference.
// - A deferred-payment confirmation includes the related installment, amount due and confirmation date
//   and must not be labelled as a paid receipt.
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

const ids = {
  paidReq: oid(),
  deferredReq: oid(),
  unsettledReq: oid(),
};

const item = (code, creditHours, isRepeated) => ({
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
    { _id: student, fullName: 'Farida Nasser', email: 'farida.nasser@student.guc.edu.eg', role: 'advising-student', accountStatus: 'active' },
    { _id: advisorId, fullName: 'Advisor One', email: 'advisor.one@guc.edu.eg', role: 'advisor' },
    { _id: coordinatorId, fullName: 'Coord One', email: 'coord.one@guc.edu.eg', role: 'coordinator' },
  ]);

  await db.collection('studentprofiles').insertOne({
    _id: profileId,
    user: student,
    studentId: '49-10010',
    studentType: 'Advising Student',
    major: 'DMET',
    currentSemester: 9,
  });

  await db.collection('academicterms').insertOne({
    _id: termId,
    academicYear: '2026/2027',
    season: 'Spring',
  });

  await db.collection('extrahoursrequests').insertMany([
    {
      _id: ids.paidReq,
      student,
      studentProfile: profileId,
      advisor: advisorId,
      term: termId,
      currency: 'EGP',
      courses: [item('DMET 706', 4, true)],
      totalHours: 4,
      totalCost: 4000,
      coordinatorDecision: 'approved',
      decidedBy: coordinatorId,
      decidedAt: new Date('2026-10-05T10:00:00Z'),
      status: 'Paid',
      settlementOption: 'pay_now',
      settlementStatus: 'paid',
      createdAt: new Date('2026-10-01T10:00:00Z'),
    },
    {
      _id: ids.deferredReq,
      student,
      studentProfile: profileId,
      advisor: advisorId,
      term: termId,
      currency: 'EGP',
      courses: [item('AS 102', 2, false)],
      totalHours: 2,
      totalCost: 1600,
      coordinatorDecision: 'approved',
      decidedBy: coordinatorId,
      decidedAt: new Date('2026-10-05T10:00:00Z'),
      status: 'Deferred to Next Installment',
      settlementOption: 'next_installment',
      settlementStatus: 'deferred',
      createdAt: new Date('2026-10-01T10:00:00Z'),
    },
    {
      _id: ids.unsettledReq,
      student,
      studentProfile: profileId,
      advisor: advisorId,
      term: termId,
      currency: 'EGP',
      courses: [item('HUMA 101', 2, false)],
      totalHours: 2,
      totalCost: 1600,
      coordinatorDecision: 'approved',
      decidedBy: coordinatorId,
      decidedAt: new Date('2026-10-05T10:00:00Z'),
      status: 'Awaiting Payment Choice',
      settlementOption: null,
      settlementStatus: 'unsettled',
      createdAt: new Date('2026-10-01T10:00:00Z'),
    },
  ]);

  await db.collection('extrahourspayments').insertOne({
    request: ids.paidReq,
    student,
    studentProfile: profileId,
    method: 'gateway',
    amount: 4000,
    currency: 'EGP',
    status: 'paid',
    transactionReference: 'GTW-RCPT-9401',
    cardLast4: '4242',
    paidAt: new Date('2026-10-06T12:00:00Z'),
  });

  await db.collection('extrahoursdeferredcharges').insertOne({
    request: ids.deferredReq,
    student,
    studentProfile: profileId,
    term: termId,
    installmentLabel: 'Next University Installment (Spring 2026/2027)',
    amountDue: 1600,
    currency: 'EGP',
    status: 'outstanding',
    deferredChargeReference: 'DEF-CONF-9402',
    confirmedAt: new Date('2026-10-07T12:00:00Z'),
  });
});

after(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

test('views and downloads a paid receipt with payment method and transaction reference', async () => {
  const viewRes = await asStudent(request(app).get(`${BASE}/${ids.paidReq}/settlement-document`));
  assert.equal(viewRes.status, 200);
  const doc = viewRes.body.data.document;
  assert.equal(doc.documentType, 'paid_receipt');
  assert.equal(doc.documentTitle, 'Extra-Hours Payment Receipt');
  assert.equal(doc.paymentMethod, 'gateway');
  assert.match(doc.paymentMethodLabel, /Third-Party Payment Gateway/i);
  assert.equal(doc.transactionReference, 'GTW-RCPT-9401');
  assert.equal(doc.amountPaid, 4000);

  const pdfRes = await asStudent(request(app).get(`${BASE}/${ids.paidReq}/settlement-document/pdf`));
  assert.equal(pdfRes.status, 200);
  assert.match(pdfRes.headers['content-type'], /application\/pdf/);
  assert.match(pdfRes.headers['content-disposition'], /extra-hours-payment-receipt-GTW-RCPT-9401\.pdf/);
});

test('views and downloads a deferred-payment confirmation with related installment, amount due, and confirmation date, and NEVER labels it as a paid receipt', async () => {
  const viewRes = await asStudent(request(app).get(`${BASE}/${ids.deferredReq}/settlement-document`));
  assert.equal(viewRes.status, 200);
  const doc = viewRes.body.data.document;
  assert.equal(doc.documentType, 'deferred_confirmation');
  assert.equal(doc.documentTitle, 'Deferred-Payment Confirmation');
  assert.ok(!/paid receipt/i.test(doc.documentTitle));
  assert.equal(doc.relatedInstallment, 'Next University Installment (Spring 2026/2027)');
  assert.equal(doc.amountDue, 1600);
  assert.ok(doc.confirmationDate);
  assert.equal(doc.deferredChargeReference, 'DEF-CONF-9402');

  const pdfRes = await asStudent(request(app).get(`${BASE}/${ids.deferredReq}/settlement-document/pdf`));
  assert.equal(pdfRes.status, 200);
  assert.match(pdfRes.headers['content-type'], /application\/pdf/);
  assert.match(
    pdfRes.headers['content-disposition'],
    /extra-hours-deferred-payment-confirmation-DEF-CONF-9402\.pdf/,
  );
  const pdfText = Buffer.from(pdfRes.body).toString('latin1');
  assert.ok(pdfText.includes('Deferred-Payment Confirmation'));
  assert.ok(!/paid receipt/i.test(pdfText));
});

test('returns 409 when the request has not been paid or deferred yet', async () => {
  const res = await asStudent(request(app).get(`${BASE}/${ids.unsettledReq}/settlement-document`));
  assert.equal(res.status, 409);
});
