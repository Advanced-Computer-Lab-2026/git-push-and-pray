import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import dns from 'node:dns';
import mongoose from 'mongoose';
import request from 'supertest';
import app from '../src/app.js';
import { env } from '../src/config/env.js';
import WorkflowAction from '../src/models/WorkflowAction.js';

const oid = () => new mongoose.Types.ObjectId();
const BASE = '/api/schedule-activity-history/export';
const ids = {
  advisor: oid(),
  coordinator: oid(),
  studentUser: oid(),
  profile: oid(),
  term: oid(),
  reopened: oid(),
  processed: oid(),
};

const asRole = (role, req) => req.set('x-role', role);

before(async () => {
  assert.ok(env.mongoDbName.startsWith('guc_test_'), 'refusing to run outside a guc_test_ database');
  if (env.mongoDnsServers.length > 0) dns.setServers(env.mongoDnsServers);
  await mongoose.connect(env.mongoUri, { dbName: env.mongoDbName, serverSelectionTimeoutMS: 15000 });
  await mongoose.connection.dropDatabase();
  await WorkflowAction.init();

  const db = mongoose.connection.db;
  await db.collection('users').insertMany([
    {
      _id: ids.advisor,
      fullName: '=HYPERLINK("x")',
      email: 'advisor@guc.edu.eg',
      role: 'advisor',
    },
    {
      _id: ids.coordinator,
      fullName: 'Test Coordinator',
      email: 'coordinator@guc.edu.eg',
      role: 'coordinator',
    },
    {
      _id: ids.studentUser,
      fullName: 'Ali, "Nour"',
      email: 'nour.ali@student.guc.edu.eg',
      role: 'advising-student',
    },
  ]);
  await db.collection('studentprofiles').insertOne({
    _id: ids.profile,
    user: ids.studentUser,
    studentId: '58-50001',
    studentType: 'Advising Student',
    major: 'Computer Science',
    currentSemester: 5,
  });
  await db.collection('academicterms').insertOne({
    _id: ids.term,
    academicYear: '2025/2026',
    season: 'Spring',
  });
  await db.collection('workflowactions').insertMany([
    {
      _id: ids.reopened,
      studentProfile: ids.profile,
      term: ids.term,
      action: 'reopened',
      actor: ids.advisor,
      source: 'system',
      occurredAt: new Date('2026-03-11T10:00:00.000Z'),
    },
    {
      _id: ids.processed,
      studentProfile: ids.profile,
      term: ids.term,
      action: 'processed',
      actor: ids.advisor,
      source: 'system',
      occurredAt: new Date('2026-03-10T10:00:00.000Z'),
    },
  ]);
});

after(async () => {
  if (env.mongoDbName.startsWith('guc_test_')) await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

test('Req 126: exports the matching displayed history as a spreadsheet-safe CSV', async () => {
  const response = await asRole(
    'coordinator',
    request(app).get(BASE).query({
      actionType: 'reopened',
      startDate: '2026-03-11',
      endDate: '2026-03-11',
      search: '58-50001',
    }),
  );

  assert.equal(response.status, 200, response.text);
  assert.match(response.headers['content-type'], /text\/csv/);
  assert.match(response.headers['content-disposition'], /^attachment; filename="schedule-activity-history-\d{4}-\d{2}-\d{2}\.csv"$/);
  assert.equal(response.headers['cache-control'], 'no-store');
  assert.ok(response.text.startsWith('\uFEFF'));

  const rows = response.text.replace(/^\uFEFF/, '').trimEnd().split('\r\n');
  assert.equal(rows.length, 2);
  assert.match(rows[0], /"Date and time \(ISO 8601\)","Student ID"/);
  assert.match(rows[1], /"58-50001","Ali, ""Nour""","Schedule reopened"/);
  assert.match(rows[1], /"'=HYPERLINK\(""x""\)","advisor@guc\.edu\.eg","advisor","Spring 2025\/2026"$/);
  assert.doesNotMatch(response.text, /Schedule processed/);
});

test('Req 126: validates filters and restricts export to Coordinators and Administrators', async () => {
  assert.equal((await asRole('coordinator', request(app).get(BASE).query({ actionType: 'draft_started' }))).status, 400);
  assert.equal((await request(app).get(BASE)).status, 401);

  for (const role of ['advisor', 'normal-student', 'advising-student']) {
    assert.equal((await asRole(role, request(app).get(BASE))).status, 403, role);
  }

  for (const role of ['coordinator', 'administrator']) {
    const response = await asRole(role, request(app).get(BASE));
    assert.equal(response.status, 200, response.text);
    assert.match(response.headers['content-type'], /text\/csv/);
  }
});
