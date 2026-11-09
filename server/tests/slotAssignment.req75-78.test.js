// Reqs 75-78: slot list / assign / change / remove in a student's draft schedule.
// Integration test: needs MongoDB (MONGODB_URI). It uses its own throw-away database (guc_test_*).
// Req 61/62/70 data (courses, terms, offerings, students) is seeded minimally below only to run the test.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import dns from 'node:dns';
import mongoose from 'mongoose';
import request from 'supertest';
import app from '../src/app.js';
import { env } from '../src/config/env.js';
import CourseOffering from '../src/models/CourseOffering.js';
import Schedule from '../src/models/Schedule.js';

const oid = () => new mongoose.Types.ObjectId();
const BASE = '/api/slot-management';
const as = (role) => (req) => req.set('x-role', role);

const ids = { term: oid(), course: oid(), course2: oid(), offering: oid(), offering2: oid(), unpublished: oid() };
const students = [0, 1, 2].map(() => ({ user: oid(), profile: oid(), schedule: oid() }));
const slot = (type, day, startTime, endTime, capacity, assigned = 0) => ({
  _id: oid(), componentType: type, groupNumber: '1', day, startTime, endTime, location: 'H1', capacity, assignedStudentsCount: assigned,
});
const S = {
  lecA: slot('lecture', 'Monday', '08:30', '10:00', 5),
  lecB: slot('lecture', 'Tuesday', '08:30', '10:00', 5),
  tutA: slot('tutorial', 'Wednesday', '10:00', '11:30', 5),
  labA: slot('lab', 'Thursday', '10:00', '11:30', 5),
  last: slot('tutorial', 'Saturday', '08:30', '10:00', 1),
  full: slot('lecture', 'Sunday', '08:30', '10:00', 2, 2),
  clashOther: slot('lecture', 'Monday', '09:30', '11:00', 5), // overlaps lecA (other course)
  other: slot('lecture', 'Thursday', '13:00', '14:30', 5), // second course
  hidden: slot('lecture', 'Friday', '08:30', '10:00', 5),
};

const count = async (offeringId, slotId) => {
  const offering = await CourseOffering.findById(offeringId).lean();
  return offering.slots.find((s) => String(s._id) === String(slotId)).assignedStudentsCount;
};
const held = async (index) => {
  const schedule = await Schedule.findById(students[index].schedule).lean();
  return schedule.entries.flatMap((entry) => entry.assignedSlots.map(String)).sort();
};
const url = (index, offering = ids.offering) => `${BASE}/students/${students[index].user}/offerings/${offering}/slots`;

before(async () => {
  assert.ok(env.mongoDbName.startsWith('guc_test_'), 'refusing to run outside a guc_test_ database');
  if (env.mongoDnsServers.length > 0) dns.setServers(env.mongoDnsServers);
  await mongoose.connect(env.mongoUri, { dbName: env.mongoDbName, serverSelectionTimeoutMS: 15000 });
  await mongoose.connection.dropDatabase();
  const db = mongoose.connection.db;
  await db.collection('courses').insertMany([
    { _id: ids.course, code: 'CSEN 101', codeKey: 'CSEN101', name: 'Intro' },
    { _id: ids.course2, code: 'MATH 101', codeKey: 'MATH101', name: 'Maths' },
  ]);
  await db.collection('courseofferings').insertMany([
    { _id: ids.offering, course: ids.course, term: ids.term, published: true, slots: [S.lecA, S.lecB, S.tutA, S.labA, S.last, S.full] },
    { _id: ids.offering2, course: ids.course2, term: ids.term, published: true, slots: [S.other, S.clashOther] },
    { _id: ids.unpublished, course: oid(), term: ids.term, published: false, slots: [S.hidden] },
  ]);
  await db.collection('users').insertMany(students.map((s, i) => ({ _id: s.user, fullName: `Student ${i}`, email: `s${i}@student.guc.edu.eg`, role: 'advising-student' })));
  await db.collection('studentprofiles').insertMany(students.map((s, i) => ({ _id: s.profile, user: s.user, studentId: `55-0000${i}` })));
  await db.collection('schedules').insertMany(students.map((s) => ({
    _id: s.schedule, student: s.profile, term: ids.term, status: 'draft', __v: 0,
    entries: [
      { _id: oid(), courseOffering: ids.offering, assignedSlots: [] },
      { _id: oid(), courseOffering: ids.offering2, assignedSlots: [] },
      { _id: oid(), courseOffering: ids.unpublished, assignedSlots: [] },
    ],
  })));
});

after(async () => {
  if (env.mongoDbName.startsWith('guc_test_')) await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

test('Req 75: lists slots with remaining capacity, marks full slots; unpublished offering is hidden', async () => {
  const res = await as('advisor')(request(app).get(url(0)));
  assert.equal(res.status, 200);
  const byId = Object.fromEntries(res.body.data.slots.map((s) => [s.id, s]));
  assert.equal(byId[S.lecA._id].remaining, 5);
  assert.equal(byId[S.full._id].full, true);
  assert.equal(byId[S.full._id].remaining, 0);
  assert.equal(byId[S.lecA._id].full, false);
  assert.deepEqual(['lecture', 'tutorial', 'lab'].every((t) => res.body.data.slots.some((s) => s.type === t)), true);
  const hidden = await as('coordinator')(request(app).get(url(0, ids.unpublished)));
  assert.equal(hidden.status, 404);
});

test('Req 76: assigns lecture, tutorial and lab; counters go up', async () => {
  for (const s of [S.lecA, S.tutA, S.labA]) {
    const res = await as('advisor')(request(app).post(url(0))).send({ slotId: String(s._id) });
    assert.equal(res.status, 201, res.text);
  }
  assert.equal(await count(ids.offering, S.lecA._id), 1);
  assert.equal(await count(ids.offering, S.tutA._id), 1);
  assert.equal(await count(ids.offering, S.labA._id), 1);
  assert.deepEqual(await held(0), [S.lecA, S.tutA, S.labA].map((s) => String(s._id)).sort());
  const again = await as('advisor')(request(app).post(url(0))).send({ slotId: String(S.lecA._id) });
  assert.equal(again.status, 409);
  const second = await as('advisor')(request(app).post(url(0))).send({ slotId: String(S.lecB._id) });
  assert.equal(second.status, 409, 'second lecture needs change, not assign');
  assert.equal(await count(ids.offering, S.lecA._id), 1);
});

test('Req 76: overlap with another draft slot is rejected and names the clash; no seat is taken', async () => {
  const first = await as('advisor')(request(app).post(url(1))).send({ slotId: String(S.lecA._id) });
  assert.equal(first.status, 201);
  const fine = await as('advisor')(request(app).post(url(1, ids.offering2))).send({ slotId: String(S.other._id) });
  assert.equal(fine.status, 201); // Thursday 13:00 does not clash
  // A different course on Monday 09:30-11:00 intersects CSEN 101 Monday 08:30-10:00.
  const overlap = await as('advisor')(request(app).post(url(1, ids.offering2))).send({ slotId: String(S.clashOther._id) });
  assert.equal(overlap.status, 409);
  assert.match(overlap.body.message, /Overlaps with CSEN 101 lecture \(Monday 08:30–10:00\)/);
  assert.equal(await count(ids.offering2, S.clashOther._id), 0);
  assert.ok(!(await held(1)).includes(String(S.clashOther._id)));
});

test('Req 77: change reserves the new seat and frees the old one', async () => {
  const before = [await count(ids.offering, S.lecA._id), await count(ids.offering, S.lecB._id)];
  const res = await as('coordinator')(request(app).put(`${url(0)}/${S.lecA._id}`)).send({ newSlotId: String(S.lecB._id) });
  assert.equal(res.status, 200, res.text);
  assert.equal(await count(ids.offering, S.lecA._id), before[0] - 1);
  assert.equal(await count(ids.offering, S.lecB._id), before[1] + 1);
  assert.ok((await held(0)).includes(String(S.lecB._id)));
  assert.ok(!(await held(0)).includes(String(S.lecA._id)));
  const wrongType = await as('advisor')(request(app).put(`${url(0)}/${S.lecB._id}`)).send({ newSlotId: String(S.tutA._id) });
  assert.equal(wrongType.status, 400);
});

test('Req 77: change to a full slot fails cleanly and leaves everything unchanged', async () => {
  const lecB = await count(ids.offering, S.lecB._id);
  const res = await as('advisor')(request(app).put(`${url(0)}/${S.lecB._id}`)).send({ newSlotId: String(S.full._id) });
  assert.equal(res.status, 409);
  assert.match(res.body.message, /full/);
  assert.equal(await count(ids.offering, S.full._id), 2);
  assert.equal(await count(ids.offering, S.lecB._id), lecB);
  assert.ok((await held(0)).includes(String(S.lecB._id)));
});

test('Req 76: a full slot cannot be assigned', async () => {
  const res = await as('advisor')(request(app).post(url(2))).send({ slotId: String(S.full._id) });
  assert.equal(res.status, 409);
  assert.equal(await count(ids.offering, S.full._id), 2);
  assert.deepEqual(await held(2), []);
});

test('Req 76: last-seat race — two parallel requests, exactly one succeeds', async () => {
  const results = await Promise.all([1, 2].map((i) =>
    as('advisor')(request(app).post(url(i))).send({ slotId: String(S.last._id) })));
  const statuses = results.map((r) => r.status).sort();
  assert.deepEqual(statuses, [201, 409]);
  assert.equal(await count(ids.offering, S.last._id), 1);
  const holders = (await Promise.all([1, 2].map(held))).filter((h) => h.includes(String(S.last._id)));
  assert.equal(holders.length, 1);
});

test('Req 78: remove frees the seat once; removing again fails and never goes below zero', async () => {
  const lecB = await count(ids.offering, S.lecB._id);
  const res = await as('advisor')(request(app).delete(`${url(0)}/${S.lecB._id}`));
  assert.equal(res.status, 200, res.text);
  assert.equal(await count(ids.offering, S.lecB._id), lecB - 1);
  const again = await as('advisor')(request(app).delete(`${url(0)}/${S.lecB._id}`));
  assert.equal(again.status, 404);
  assert.equal(await count(ids.offering, S.lecB._id), lecB - 1);
  const never = await as('advisor')(request(app).delete(`${url(2)}/${S.lecB._id}`));
  assert.equal(never.status, 404);
  assert.equal(await count(ids.offering, S.lecB._id), lecB - 1);
});

test('wrong role, bad IDs and unknown records get the right status codes', async () => {
  for (const role of ['normal-student', 'advising-student', 'administrator']) {
    const res = await as(role)(request(app).post(url(0))).send({ slotId: String(S.lecA._id) });
    assert.equal(res.status, 403, role);
  }
  assert.equal((await request(app).get(url(0))).status, 401);
  assert.equal((await as('advisor')(request(app).get(`${BASE}/students/nope/offerings/${ids.offering}/slots`))).status, 400);
  assert.equal((await as('advisor')(request(app).post(url(0))).send({ slotId: 'bad' })).status, 400);
  assert.equal((await as('advisor')(request(app).post(url(0))).send({})).status, 400);
  assert.equal((await as('advisor')(request(app).post(url(0))).send({ slotId: String(oid()) })).status, 404);
  assert.equal((await as('advisor')(request(app).delete(`${url(0)}/bad`))).status, 400);
  assert.equal((await as('advisor')(request(app).get(`${BASE}/students/${oid()}/draft`))).status, 404);
  const draft = await as('advisor')(request(app).get(`${BASE}/students/${students[0].user}/draft`));
  assert.equal(draft.status, 200);
  assert.equal(draft.body.data.courses.length, 3);
  assert.equal(draft.body.data.courses.filter((c) => !c.published).length, 1);
});
