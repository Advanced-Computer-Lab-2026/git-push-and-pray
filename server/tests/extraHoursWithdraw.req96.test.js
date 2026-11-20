// Req 96: An Advisor withdraws an extra-hours request before Coordinator approval.
// An approved, rejected, paid or deferred request cannot be withdrawn.
// Approved requests use the cancellation or refund flow.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import dns from 'node:dns';
import mongoose from 'mongoose';
import request from 'supertest';
import app from '../src/app.js';
import { env } from '../src/config/env.js';

const oid = () => new mongoose.Types.ObjectId();
const LIST_ENDPOINT = '/api/extra-hours-requests/advisor';
const withdrawEndpoint = (id) => `/api/extra-hours-requests/${id}/withdraw`;
const asAdvisor = (req) => req.set('x-role', 'advisor');

const studentId = oid();
const profileId = oid();
const advisorId = new mongoose.Types.ObjectId('64f000000000000000000002');
const coordinatorId = oid();
const termId = oid();

const reqPendingId = oid();
const reqApprovedId = oid();
const reqRejectedId = oid();
const reqPaidId = oid();
const reqDeferredId = oid();

before(async () => {
  assert.ok(env.mongoDbName.startsWith('guc_test_'), 'refusing to run outside a guc_test_ database');
  if (env.mongoDnsServers.length > 0) dns.setServers(env.mongoDnsServers);
  await mongoose.connect(env.mongoUri, { dbName: env.mongoDbName, serverSelectionTimeoutMS: 15000 });
  await mongoose.connection.dropDatabase();

  const db = mongoose.connection.db;

  await db.collection('users').insertMany([
    { _id: studentId, fullName: 'Farida Nasser', email: 'farida.nasser@student.guc.edu.eg', role: 'advising-student' },
    { _id: advisorId, fullName: 'Mona Adel', email: 'seed.advisor1@guc.edu.eg', role: 'advisor' },
    { _id: coordinatorId, fullName: 'Dr. Coordinator', email: 'coord@guc.edu.eg', role: 'coordinator' },
  ]);

  await db.collection('studentprofiles').insertOne({
    _id: profileId,
    user: studentId,
    studentId: '49-10010',
    major: 'CSEN',
    currentSemester: 7,
    pendingRequestTypes: ['Extra Hours'],
  });

  await db.collection('academicterms').insertOne({
    _id: termId,
    academicYear: '2026/2027',
    season: 'Spring',
  });

  const baseCourse = [
    {
      code: 'CSEN 704',
      name: 'Advanced Computer Lab',
      creditHours: 2,
      isRepeated: false,
      pricePerHour: 800,
      subtotal: 1600,
    },
  ];

  await db.collection('extrahoursrequests').insertMany([
    {
      _id: reqPendingId,
      student: studentId,
      studentProfile: profileId,
      advisor: advisorId,
      term: termId,
      currency: 'EGP',
      courses: baseCourse,
      totalHours: 2,
      totalCost: 1600,
      coordinatorDecision: 'pending',
      status: 'Pending Approval',
      settlementOption: null,
      settlementStatus: 'unsettled',
    },
    {
      _id: reqApprovedId,
      student: studentId,
      studentProfile: profileId,
      advisor: advisorId,
      term: termId,
      currency: 'EGP',
      courses: baseCourse,
      totalHours: 2,
      totalCost: 1600,
      coordinatorDecision: 'approved',
      decidedBy: coordinatorId,
      status: 'Awaiting Payment Choice',
      settlementOption: null,
      settlementStatus: 'unsettled',
    },
    {
      _id: reqRejectedId,
      student: studentId,
      studentProfile: profileId,
      advisor: advisorId,
      term: termId,
      currency: 'EGP',
      courses: baseCourse,
      totalHours: 2,
      totalCost: 1600,
      coordinatorDecision: 'rejected',
      decidedBy: coordinatorId,
      status: 'Rejected',
      settlementOption: null,
      settlementStatus: 'unsettled',
    },
    {
      _id: reqPaidId,
      student: studentId,
      studentProfile: profileId,
      advisor: advisorId,
      term: termId,
      currency: 'EGP',
      courses: baseCourse,
      totalHours: 2,
      totalCost: 1600,
      coordinatorDecision: 'approved',
      decidedBy: coordinatorId,
      status: 'Paid',
      settlementOption: 'pay_now',
      settlementStatus: 'paid',
    },
    {
      _id: reqDeferredId,
      student: studentId,
      studentProfile: profileId,
      advisor: advisorId,
      term: termId,
      currency: 'EGP',
      courses: baseCourse,
      totalHours: 2,
      totalCost: 1600,
      coordinatorDecision: 'approved',
      decidedBy: coordinatorId,
      status: 'Deferred to Next Installment',
      settlementOption: 'next_installment',
      settlementStatus: 'deferred',
    },
  ]);
});

after(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

test('advisor can withdraw a Pending Approval extra-hours request before Coordinator approval', async () => {
  const listRes = await asAdvisor(request(app).get(LIST_ENDPOINT));
  assert.equal(listRes.status, 200);
  const pendingItem = listRes.body.data.requests.find((r) => r.id === String(reqPendingId));
  assert.equal(pendingItem.canWithdraw, true);

  const withdrawRes = await asAdvisor(request(app).post(withdrawEndpoint(reqPendingId)));
  assert.equal(withdrawRes.status, 200);
  assert.equal(withdrawRes.body.data.request.status, 'Withdrawn');
  assert.equal(withdrawRes.body.data.request.canWithdraw, false);
  assert.ok(withdrawRes.body.data.request.withdrawnAt);

  // A second withdrawal attempt on the same request is rejected with 409
  const repeatRes = await asAdvisor(request(app).post(withdrawEndpoint(reqPendingId)));
  assert.equal(repeatRes.status, 409);
});

test('approved, rejected, paid, and deferred requests cannot be withdrawn and instruct using cancellation/refund flow for approved requests', async () => {
  const approvedRes = await asAdvisor(request(app).post(withdrawEndpoint(reqApprovedId)));
  assert.equal(approvedRes.status, 409);
  assert.match(approvedRes.body.message, /cancellation or refund flow/i);

  const paidRes = await asAdvisor(request(app).post(withdrawEndpoint(reqPaidId)));
  assert.equal(paidRes.status, 409);
  assert.match(paidRes.body.message, /cancellation or refund flow/i);

  const deferredRes = await asAdvisor(request(app).post(withdrawEndpoint(reqDeferredId)));
  assert.equal(deferredRes.status, 409);
  assert.match(deferredRes.body.message, /cancellation or refund flow/i);

  const rejectedRes = await asAdvisor(request(app).post(withdrawEndpoint(reqRejectedId)));
  assert.equal(rejectedRes.status, 409);
  assert.match(rejectedRes.body.message, /rejected extra-hours request cannot be withdrawn/i);
});

test('restricts withdrawal endpoints to advisor role', async () => {
  assert.equal((await request(app).get(LIST_ENDPOINT)).status, 401);
  for (const role of ['normal-student', 'advising-student', 'coordinator', 'administrator']) {
    const res = await request(app).post(withdrawEndpoint(reqPendingId)).set('x-role', role);
    assert.equal(res.status, 403, role);
  }
});
