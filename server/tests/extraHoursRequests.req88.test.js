// Req 88: an Advising Student views a Coordinator-approved extra-hours request with its courses, credit hours,
// price per hour, subtotals and total cost.
// Integration test (needs MONGODB_URI) on its own throw-away database (guc_test_*).
// Requests are inserted directly, standing in for the request/approval flow of Reqs 83-87.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import dns from 'node:dns';
import mongoose from 'mongoose';
import request from 'supertest';
import app from '../src/app.js';
import { env } from '../src/config/env.js';
import { createMockToken } from '../src/middleware/authMiddleware.js';

const oid = () => new mongoose.Types.ObjectId();
const BASE = '/api/extra-hours-requests/approved';
const STUDENT_ID = '64f000000000000000000001'; // the id used by the x-role test identity
const asStudent = (req) => req.set('x-role', 'advising-student');

const advisorId = oid();
const coordinatorId = oid();
const termId = oid();
const otherStudentId = oid();
const ids = { approved: oid(), deferred: oid(), pending: oid(), rejected: oid(), otherStudent: oid() };

const item = (code, creditHours, isRepeated, subtotal) => ({
  course: oid(), code, name: `${code} name`, creditHours, isRepeated, pricePerHour: isRepeated ? 1000 : 800, subtotal: subtotal ?? creditHours * (isRepeated ? 1000 : 800),
});
const requestDoc = (_id, student, fields) => ({
  _id, student, studentProfile: oid(), advisor: advisorId, term: termId, currency: 'EGP', totalHours: 0, totalCost: 0,
  settlementOption: null, settlementStatus: 'unsettled', createdAt: new Date('2026-10-01T10:00:00Z'), ...fields,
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
  await db.collection('academicterms').insertOne({ _id: termId, academicYear: '2026/2027', season: 'Spring' });
  const student = new mongoose.Types.ObjectId(STUDENT_ID);
  const approved = { coordinatorDecision: 'approved', decidedBy: coordinatorId };
  await db.collection('extrahoursrequests').insertMany([
    requestDoc(ids.approved, student, {
      ...approved,
      // stored subtotal of CSEN 401 is wrong on purpose: the API must recalculate hours x price
      courses: [item('CSEN 401', 2, true, 1), item('DE 404', 1, false)],
      coordinatorNote: 'Eligibility confirmed.',
      decidedAt: new Date('2026-10-05T10:00:00Z'),
      status: 'Awaiting Payment Choice',
    }),
    requestDoc(ids.deferred, student, {
      ...approved,
      courses: [item('HUMA 101', 2, false)],
      decidedAt: new Date('2026-09-01T10:00:00Z'),
      status: 'Deferred to Next Installment',
      settlementOption: 'next_installment',
      settlementStatus: 'deferred',
    }),
    requestDoc(ids.pending, student, { coordinatorDecision: 'pending', courses: [item('CSEN 501', 3, false)], status: 'Pending Approval' }),
    requestDoc(ids.rejected, student, { coordinatorDecision: 'rejected', courses: [item('CSEN 502', 3, false)], status: 'Rejected' }),
    requestDoc(ids.otherStudent, otherStudentId, { ...approved, courses: [item('CSEN 601', 3, false)], decidedAt: new Date(), status: 'Awaiting Payment Choice' }),
  ]);
});

after(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

test('lists only my Coordinator-approved requests, newest decision first', async () => {
  const res = await asStudent(request(app).get(BASE));
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.data.requests.map((r) => r.id), [String(ids.approved), String(ids.deferred)]);
});

test('shows courses, credit hours, price per hour, recalculated subtotals and the total cost', async () => {
  const res = await asStudent(request(app).get(BASE));
  const [first] = res.body.data.requests;
  assert.deepEqual(
    first.courses.map(({ code, creditHours, pricePerHour, subtotal, isRepeated }) => ({ code, creditHours, pricePerHour, subtotal, isRepeated })),
    [
      { code: 'CSEN 401', creditHours: 2, pricePerHour: 1000, subtotal: 2000, isRepeated: true },
      { code: 'DE 404', creditHours: 1, pricePerHour: 800, subtotal: 800, isRepeated: false },
    ],
  );
  assert.equal(first.totalHours, 3);
  assert.equal(first.totalCost, 2800);
  assert.equal(first.currency, 'EGP');
  assert.equal(first.advisor.fullName, 'Advisor One');
  assert.equal(first.decidedBy.fullName, 'Coord One');
  assert.equal(first.term.label, 'Spring 2026/2027');
  assert.equal(first.coordinatorNote, 'Eligibility confirmed.');
  assert.equal(first.status, 'Awaiting Payment Choice');
});

test('returns one approved request by id', async () => {
  const res = await asStudent(request(app).get(`${BASE}/${ids.deferred}`));
  assert.equal(res.status, 200);
  assert.equal(res.body.data.request.totalCost, 1600);
  assert.equal(res.body.data.request.settlementStatus, 'deferred');
});

test('pending, rejected and other students\' requests are not found', async () => {
  for (const id of [ids.pending, ids.rejected, ids.otherStudent]) {
    const res = await asStudent(request(app).get(`${BASE}/${id}`));
    assert.equal(res.status, 404, `request ${id}`);
  }
  const bad = await asStudent(request(app).get(`${BASE}/not-an-id`));
  assert.equal(bad.status, 400);
});

test('a student with no approved requests gets an empty list', async () => {
  const token = createMockToken({ role: 'advising-student', _id: String(oid()) });
  const res = await request(app).get(BASE).set('Authorization', `Bearer ${token}`);
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.data.requests, []);
});

test('only advising students can use the endpoint', async () => {
  assert.equal((await request(app).get(BASE)).status, 401);
  for (const role of ['normal-student', 'advisor', 'coordinator', 'administrator']) {
    const res = await request(app).get(BASE).set('x-role', role);
    assert.equal(res.status, 403, role);
  }
});
