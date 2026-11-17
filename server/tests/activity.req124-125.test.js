import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import dns from 'node:dns';
import mongoose from 'mongoose';
import request from 'supertest';
import app from '../src/app.js';
import { env } from '../src/config/env.js';
import WorkflowAction from '../src/models/WorkflowAction.js';

const oid = () => new mongoose.Types.ObjectId();
const BASE = '/api/schedule-activity-history';
const ids = {
  advisor: oid(),
  coordinator: oid(),
  administrator: oid(),
  otherAdvisor: oid(),
  studentUserA: oid(),
  studentUserB: oid(),
  profileA: oid(),
  profileB: oid(),
  term: oid(),
  processedA: oid(),
  reopenedA: oid(),
  processedB: oid(),
  excluded: oid(),
};

const asRole = (role, req) => req.set('x-role', role);
const fromCoordinator = (req) => asRole('coordinator', req);

before(async () => {
  assert.ok(env.mongoDbName.startsWith('guc_test_'), 'refusing to run outside a guc_test_ database');
  if (env.mongoDnsServers.length > 0) dns.setServers(env.mongoDnsServers);
  await mongoose.connect(env.mongoUri, { dbName: env.mongoDbName, serverSelectionTimeoutMS: 15000 });
  await mongoose.connection.dropDatabase();
  await WorkflowAction.init();

  const db = mongoose.connection.db;
  await db.collection('users').insertMany([
    { _id: ids.advisor, fullName: 'Dr. Mona Adel', email: 'mona.adel@guc.edu.eg', role: 'advisor' },
    { _id: ids.coordinator, fullName: 'Omar Nabil', email: 'omar.nabil@guc.edu.eg', role: 'coordinator' },
    { _id: ids.administrator, fullName: 'Hana Samir', email: 'hana.samir@guc.edu.eg', role: 'administrator' },
    { _id: ids.otherAdvisor, fullName: 'Dr. Karim Amin', email: 'karim.amin@guc.edu.eg', role: 'advisor' },
    { _id: ids.studentUserA, fullName: 'Nour Ali', email: 'nour.ali@student.guc.edu.eg', role: 'advising-student' },
    { _id: ids.studentUserB, fullName: 'Mariam Fathy', email: 'mariam.fathy@student.guc.edu.eg', role: 'advising-student' },
  ]);
  await db.collection('studentprofiles').insertMany([
    {
      _id: ids.profileA,
      user: ids.studentUserA,
      studentId: '58-10101',
      studentType: 'Advising Student',
      major: 'Computer Science',
      currentSemester: 5,
    },
    {
      _id: ids.profileB,
      user: ids.studentUserB,
      studentId: '58-20202',
      studentType: 'Advising Student',
      major: 'Media Engineering',
      currentSemester: 7,
    },
  ]);
  await db.collection('academicterms').insertOne({
    _id: ids.term,
    academicYear: '2025/2026',
    season: 'Spring',
  });
  await db.collection('workflowactions').insertMany([
    {
      _id: ids.processedA,
      studentProfile: ids.profileA,
      term: ids.term,
      action: 'processed',
      actor: ids.advisor,
      source: 'system',
      occurredAt: new Date('2026-03-10T09:00:00.000Z'),
    },
    {
      _id: ids.reopenedA,
      studentProfile: ids.profileA,
      term: ids.term,
      action: 'reopened',
      actor: ids.coordinator,
      source: 'system',
      occurredAt: new Date('2026-03-11T10:00:00.000Z'),
    },
    {
      _id: ids.processedB,
      studentProfile: ids.profileB,
      term: ids.term,
      action: 'processed',
      actor: ids.administrator,
      source: 'system',
      occurredAt: new Date('2026-03-10T16:30:00.000Z'),
    },
    {
      _id: ids.excluded,
      studentProfile: ids.profileA,
      term: ids.term,
      action: 'draft_started',
      actor: ids.otherAdvisor,
      source: 'system',
      occurredAt: new Date('2026-03-12T10:00:00.000Z'),
    },
  ]);
});

after(async () => {
  if (env.mongoDbName.startsWith('guc_test_')) await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

test('Req 124: filters the schedule activity history by action type and inclusive date range', async () => {
  const all = await fromCoordinator(request(app).get(BASE));
  assert.equal(all.status, 200, all.text);
  assert.equal(all.body.data.total, 3);
  assert.deepEqual(all.body.data.activities.map((entry) => entry.actionType), ['reopened', 'processed', 'processed']);

  const action = await fromCoordinator(request(app).get(BASE).query({ actionType: 'reopened' }));
  assert.equal(action.status, 200, action.text);
  assert.deepEqual(action.body.data.activities.map((entry) => entry.id), [String(ids.reopenedA)]);

  const dateRange = await fromCoordinator(
    request(app).get(BASE).query({ startDate: '2026-03-10', endDate: '2026-03-10' }),
  );
  assert.equal(dateRange.status, 200, dateRange.text);
  assert.deepEqual(
    dateRange.body.data.activities.map((entry) => entry.id),
    [String(ids.processedB), String(ids.processedA)],
  );

  const combined = await fromCoordinator(
    request(app).get(BASE).query({ actionType: 'processed', startDate: '2026-03-10T16:00:00Z' }),
  );
  assert.equal(combined.status, 200, combined.text);
  assert.deepEqual(combined.body.data.activities.map((entry) => entry.id), [String(ids.processedB)]);
});

test('Req 125: searches by student ID or staff full name and email', async () => {
  const student = await fromCoordinator(request(app).get(BASE).query({ search: '58-10101' }));
  assert.equal(student.status, 200, student.text);
  assert.deepEqual(
    student.body.data.activities.map((entry) => entry.id),
    [String(ids.reopenedA), String(ids.processedA)],
  );

  const staffName = await fromCoordinator(request(app).get(BASE).query({ search: 'mona adel' }));
  assert.equal(staffName.status, 200, staffName.text);
  assert.deepEqual(staffName.body.data.activities.map((entry) => entry.id), [String(ids.processedA)]);
  assert.equal(staffName.body.data.activities[0].staffMember.fullName, 'Dr. Mona Adel');
  assert.equal(staffName.body.data.activities[0].staffMember.role, 'advisor');

  const staffEmail = await fromCoordinator(
    request(app).get(BASE).query({ search: 'OMAR.NABIL@GUC.EDU.EG' }),
  );
  assert.equal(staffEmail.status, 200, staffEmail.text);
  assert.deepEqual(staffEmail.body.data.activities.map((entry) => entry.id), [String(ids.reopenedA)]);

  const noMatch = await fromCoordinator(request(app).get(BASE).query({ search: '.*' }));
  assert.equal(noMatch.status, 200, noMatch.text);
  assert.deepEqual(noMatch.body.data.activities, []);
});

test('Reqs 124-125: rejects invalid filters and restricts access to Coordinators and Administrators', async () => {
  assert.equal((await fromCoordinator(request(app).get(BASE).query({ actionType: 'draft_started' }))).status, 400);
  assert.equal((await fromCoordinator(request(app).get(BASE).query({ startDate: '2026-02-30' }))).status, 400);
  assert.equal(
    (await fromCoordinator(request(app).get(BASE).query({ startDate: '2026-03-12', endDate: '2026-03-10' }))).status,
    400,
  );
  assert.equal((await fromCoordinator(request(app).get(BASE).query({ search: 'x'.repeat(121) }))).status, 400);

  assert.equal((await request(app).get(BASE)).status, 401);
  for (const role of ['advisor', 'normal-student', 'advising-student']) {
    assert.equal((await asRole(role, request(app).get(BASE))).status, 403, role);
  }

  for (const role of ['coordinator', 'administrator']) {
    const response = await asRole(role, request(app).get(BASE));
    assert.equal(response.status, 200, response.text);
  }
});
