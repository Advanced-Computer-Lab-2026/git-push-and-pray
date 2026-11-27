// Reqs 79-82: draft schedule validation, ready for student review, process, reopen.
// Integration test (needs MONGODB_URI) on its own throw-away database (guc_test_*).
// Minimal seed standing in for reqs 61/62/70 (courses, term, offerings, students) and 75-78 (assigned slots).
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import dns from 'node:dns';
import mongoose from 'mongoose';
import request from 'supertest';
import app from '../src/app.js';
import { env } from '../src/config/env.js';
import { createMockToken } from '../src/middleware/authMiddleware.js';
import Schedule from '../src/models/Schedule.js';
import StudentProfile from '../src/models/StudentProfile.js';
import StudentSchedule from '../src/models/StudentSchedule.js';
import { assertSlotChangeRequestsOpen } from '../src/services/scheduleWorkflowService.js';

const oid = () => new mongoose.Types.ObjectId();
const BASE = '/api/schedule-workflow/students';
const as = (role) => (req) => req.set('x-role', role);
const slot = (type, day, startTime, endTime, capacity = 5, assigned = 0) => ({
  _id: oid(), componentType: type, groupNumber: '1', day, startTime, endTime, location: 'H1', capacity, assignedStudentsCount: assigned,
});

const termId = oid();
const otherTermId = oid(); // lets a second offering of the same course exist
const course = (code, creditHours, extra = {}) => ({
  _id: oid(), code, codeKey: code.toLowerCase(), name: `${code} name`, creditHours, ...extra,
});
const C = {
  csen101: course('CSEN 101', 6),
  csen100: course('CSEN 100', 6),
  math101: course('MATH 101', 6, { prerequisites: ['CSEN 100'] }),
  phys101: course('PHYS 101', 6),
  hist101: course('HIST 101', 6),
  elec101: course('ELEC 101', 6),
  mand: course('MAND 101', 6),
};
const S = {
  lec: slot('lecture', 'Monday', '08:30', '10:00'),
  tut: slot('tutorial', 'Tuesday', '10:00', '11:30'),
  lab: slot('lab', 'Wednesday', '10:00', '11:30'),
  mathLec: slot('lecture', 'Thursday', '08:30', '10:00'),
  mathTut: slot('tutorial', 'Saturday', '08:30', '10:00'),
  physLec: slot('lecture', 'Sunday', '08:30', '10:00'),
  physClash: slot('lecture', 'Monday', '09:00', '10:30', 5, 6), // clashes with S.lec and is over capacity
  hist: slot('lecture', 'Sunday', '12:00', '13:30'),
  elec: slot('lecture', 'Tuesday', '14:00', '15:30'),
};
const O = { csen: oid(), math: oid(), phys: oid(), physB: oid(), hist: oid(), elec: oid(), unpub: oid() };

const students = {};
async function makeStudent(name, entries, profileExtra = {}) {
  const user = oid();
  const profile = oid();
  const schedule = oid();
  const db = mongoose.connection.db;
  await db.collection('users').insertOne({ _id: user, fullName: name, email: `${name}@student.guc.edu.eg`, role: 'advising-student' });
  await db.collection('studentprofiles').insertOne({ _id: profile, user, studentId: `55-${Math.floor(10000 + Math.random() * 89999)}`, major: 'CS', currentSemester: 5, ...profileExtra });
  await db.collection('schedules').insertOne({
    _id: schedule, student: profile, term: termId, status: 'draft', __v: 0,
    entries: entries.map(([courseOffering, ...held]) => ({ _id: oid(), courseOffering, assignedSlots: held.map((s) => s._id) })),
  });
  students[name] = { user, profile, schedule };
  return students[name];
}
const url = (name, action) => `${BASE}/${students[name].user}/${action}`;
const post = (role, name, action, body) => as(role)(request(app).post(url(name, action))).send(body ?? {});
const dbSchedule = (name) => mongoose.connection.db.collection('schedules').findOne({ _id: students[name].schedule });
const dbCopy = (name) => mongoose.connection.db.collection('studentschedules').findOne({ studentProfile: students[name].profile });
const dbProfile = (name) => mongoose.connection.db.collection('studentprofiles').findOne({ _id: students[name].profile });
const studentView = (name) =>
  request(app).get('/api/weekly-schedules/me').set('Authorization', `Bearer ${createMockToken({ _id: String(students[name].user), role: 'advising-student' })}`);

before(async () => {
  assert.ok(env.mongoDbName.startsWith('guc_test_'), 'refusing to run outside a guc_test_ database');
  if (env.mongoDnsServers.length > 0) dns.setServers(env.mongoDnsServers);
  await mongoose.connect(env.mongoUri, { dbName: env.mongoDbName, serverSelectionTimeoutMS: 15000 });
  await mongoose.connection.dropDatabase();
  const db = mongoose.connection.db;
  // The x-role test identity acts as the staff member recorded in the Req 123 activity history.
  await db.collection('users').insertOne({
    _id: new mongoose.Types.ObjectId('64f000000000000000000001'), fullName: 'Test Staff', email: 'staff@guc.edu.eg', role: 'coordinator',
  });
  await db.collection('academicterms').insertOne({ _id: termId, academicYear: '2026/2027', season: 'Spring' });
  await db.collection('courses').insertMany(Object.values(C));
  await db.collection('courseofferings').insertMany([
    { _id: O.csen, course: C.csen101._id, term: termId, published: true, slots: [S.lec, S.tut, S.lab] },
    { _id: O.math, course: C.math101._id, term: termId, published: true, slots: [S.mathLec, S.mathTut] },
    { _id: O.phys, course: C.phys101._id, term: termId, published: true, slots: [S.physLec] },
    { _id: O.physB, course: C.phys101._id, term: otherTermId, published: true, slots: [S.physClash] },
    { _id: O.hist, course: C.hist101._id, term: termId, published: true, slots: [S.hist] },
    { _id: O.elec, course: C.elec101._id, term: termId, published: true, slots: [S.elec] },
    { _id: O.unpub, course: C.hist101._id, term: otherTermId, published: false, slots: [S.hist] },
  ]);
  // Mandatory course: failed in an earlier attempt (Req 70 data).
  await db.collection('courserecords').insertOne({
    _id: oid(), student: null, course: C.mand._id, term: termId, attemptType: 'regular', gradePercentage: 30, mandatoryReasons: ['failed'],
  });
});

after(async () => {
  if (env.mongoDbName.startsWith('guc_test_')) await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

const issueTypes = (res) => res.body.data.validation.groups.map((g) => g.type);

test('Req 79: a valid draft shows "no issues"', async () => {
  await makeStudent('good', [[O.csen, S.lec, S.tut, S.lab], [O.phys, S.physLec]]);
  const res = await as('advisor')(request(app).get(url('good', 'validation')));
  assert.equal(res.status, 200, res.text);
  const { validation } = res.body.data;
  assert.equal(validation.valid, true);
  assert.equal(validation.hasIssues, false);
  assert.deepEqual(validation.groups, []);
  assert.equal(validation.totalCreditHours, 12);
  assert.equal(res.body.data.schedule.status, 'draft');
});

test('Req 79: lists every issue type, grouped, with course/slot, explanation and blocking flag', async () => {
  const bad = await makeStudent('bad', [
    [O.csen, S.lec], // missing tutorial + lab
    [O.math, S.mathLec, S.mathTut], // prerequisite CSEN 100 not passed
    [O.physB, S.physClash], // clashes with CSEN lecture, over capacity
    [O.unpub, S.hist], // unpublished offering; credits 24 > 18 (semester 8 allowance 24, reduced by 25% for GPA 3.8)
  ], { currentSemester: 8, gpa: 3.8 });
  await mongoose.connection.db.collection('courserecords').updateMany({ course: C.mand._id }, { $set: { student: bad.profile } });
  const res = await as('coordinator')(request(app).get(url('bad', 'validation')));
  assert.equal(res.status, 200, res.text);
  const { validation } = res.body.data;
  assert.deepEqual(issueTypes(res), [
    'missing_mandatory', 'missing_slots', 'unmet_prerequisite', 'unpublished_offering', 'clash', 'capacity', 'credit_hours',
  ]);
  assert.equal(validation.valid, false);
  const group = (type) => validation.groups.find((g) => g.type === type).issues;
  assert.match(group('missing_mandatory')[0].message, /MAND 101/);
  assert.deepEqual(group('missing_slots').map((i) => i.message).sort(), ['CSEN 101 has no lab slot assigned.', 'CSEN 101 has no tutorial slot assigned.']);
  assert.match(group('unmet_prerequisite')[0].message, /MATH 101 requires CSEN 100/);
  assert.match(group('unpublished_offering')[0].message, /not published/);
  assert.match(group('clash')[0].message, /overlaps/);
  assert.equal(group('clash')[0].slot.day, 'Monday');
  assert.match(group('capacity')[0].message, /over capacity \(6\/5\)/);
  assert.match(group('credit_hours')[0].message, /exceed/);
  assert.ok(validation.groups.every((g) => g.issues.every((i) => i.blocking === true && i.message)));
});

test('Req 79: the credit-hour maximum is the student\'s own allowance, not a flat limit', async () => {
  // Semester 5 allows 30 hours, so a 24-hour draft is valid and can be marked ready.
  await makeStudent('roomy', [[O.csen, S.lec, S.tut, S.lab], [O.phys, S.physLec], [O.hist, S.hist], [O.elec, S.elec]]);
  const res = await as('advisor')(request(app).get(url('roomy', 'validation')));
  assert.equal(res.status, 200, res.text);
  const { validation } = res.body.data;
  assert.equal(validation.totalCreditHours, 24);
  assert.equal(validation.creditLimits.max, 30);
  assert.equal(validation.valid, true, JSON.stringify(validation.groups));
});

test('Req 79: a credit-hours shortfall is only a non-blocking warning', async () => {
  await makeStudent('light', [[O.csen, S.lec, S.tut, S.lab]]);
  const res = await as('advisor')(request(app).get(url('light', 'validation')));
  const { validation } = res.body.data;
  assert.equal(validation.valid, true);
  assert.equal(validation.blockingCount, 0);
  assert.equal(validation.warningCount, 1);
  assert.equal(validation.groups[0].issues[0].blocking, false);
});

test('Req 80: ready is refused with the issues while blocking issues exist; DB unchanged', async () => {
  const res = await post('advisor', 'bad', 'ready');
  assert.equal(res.status, 409);
  assert.ok(res.body.data.validation.blockingCount > 0);
  assert.equal((await dbSchedule('bad')).status, 'draft');
  assert.equal(await dbCopy('bad'), null);
});

test('Req 80-82: full lifecycle, student visibility per status, DB state', async () => {
  // draft: hidden from the student
  assert.equal((await studentView('good')).body.data.schedule, null);
  // illegal transitions from draft
  assert.equal((await post('advisor', 'good', 'process')).status, 409);
  assert.equal((await post('advisor', 'good', 'reopen', { reason: 'because' })).status, 409);

  // ready
  const ready = await post('advisor', 'good', 'ready');
  assert.equal(ready.status, 200, ready.text);
  assert.equal(ready.body.data.schedule.status, 'ready_for_student_review');
  let doc = await dbSchedule('good');
  assert.equal(doc.status, 'ready_for_student_review');
  assert.equal(doc.slotChangeRequestsOpen, true);
  assert.ok(doc.readyAt && doc.statusChangedAt && doc.statusChangedBy);
  const copy = await dbCopy('good');
  assert.equal(copy.status, 'Ready for Student Review');
  assert.equal(copy.courses.find((c) => c.courseCode === 'CSEN 101').slots.length, 3);
  assert.equal((await dbProfile('good')).workflowStatus, 'Ready for Student Review');
  let view = (await studentView('good')).body.data.schedule;
  assert.equal(view.status, 'Ready for Student Review');
  assert.equal(view.readOnly, true);
  assert.equal(view.slotChangeRequestsOpen, true);
  await assert.doesNotReject(assertSlotChangeRequestsOpen(students.good.profile));

  // illegal from ready; slots locked
  assert.equal((await post('advisor', 'good', 'ready')).status, 409);
  assert.equal((await post('advisor', 'good', 'reopen', { reason: 'because' })).status, 409);
  const slotUrl = `/api/slot-management/students/${students.good.user}/offerings/${O.phys}/slots/${S.physLec._id}`;
  assert.equal((await as('advisor')(request(app).delete(slotUrl))).status, 409);
  assert.equal((await dbSchedule('good')).entries[1].assignedSlots.length, 1);

  // process
  const processed = await post('coordinator', 'good', 'process');
  assert.equal(processed.status, 200, processed.text);
  doc = await dbSchedule('good');
  assert.equal(doc.status, 'processed');
  assert.equal(doc.slotChangeRequestsOpen, false);
  assert.ok(doc.processedAt);
  assert.equal((await dbCopy('good')).status, 'Processed');
  assert.equal((await dbProfile('good')).workflowStatus, 'Processed');
  view = (await studentView('good')).body.data.schedule;
  assert.equal(view.status, 'Processed');
  assert.equal(view.slotChangeRequestsOpen, false);
  await assert.rejects(assertSlotChangeRequestsOpen(students.good.profile), /not open/);
  assert.equal((await post('advisor', 'good', 'process')).status, 409);
  assert.equal((await as('advisor')(request(app).delete(slotUrl))).status, 409);

  // reopen: reason required (client sends it, server enforces it)
  for (const reason of [undefined, '', '   ', 5]) {
    const res = await post('advisor', 'good', 'reopen', reason === undefined ? {} : { reason });
    assert.equal(res.status, 400, String(reason));
  }
  assert.equal((await dbSchedule('good')).status, 'processed');
  const reopened = await post('advisor', 'good', 'reopen', { reason: '  Wrong lab group  ' });
  assert.equal(reopened.status, 200, reopened.text);
  doc = await dbSchedule('good');
  assert.equal(doc.status, 'draft');
  assert.equal(doc.reopenReason, 'Wrong lab group');
  assert.ok(doc.reopenedAt);
  assert.equal((await dbCopy('good')).status, 'Draft');
  assert.equal((await dbProfile('good')).workflowStatus, 'Reopened');
  assert.equal((await studentView('good')).body.data.schedule, null, 'hidden again until marked ready');

  // slots editable again; ready -> visible again
  assert.equal((await as('advisor')(request(app).delete(slotUrl))).status, 200);
  const blocked = await post('advisor', 'good', 'ready');
  assert.equal(blocked.status, 409, 'physics lecture removed: needs revalidation');
  assert.match(JSON.stringify(blocked.body.data.validation.groups), /no lecture slot/);
  assert.equal((await as('advisor')(request(app).post(`/api/slot-management/students/${students.good.user}/offerings/${O.phys}/slots`)).send({ slotId: String(S.physLec._id) })).status, 201);
  assert.equal((await post('advisor', 'good', 'ready')).status, 200);
  assert.equal((await studentView('good')).body.data.schedule.status, 'Ready for Student Review');
  assert.equal((await dbProfile('good')).workflowStatus, 'Ready for Student Review');
});

test('Req 81: process is blocked by a pending slot-change request or unresolved extra-hours choice', async () => {
  for (const [name, extra, pattern] of [
    ['pendingSlot', { pendingRequestTypes: ['Slot Change'] }, /slot-change request/],
    ['pendingHours', { pendingRequestTypes: ['Extra Hours'] }, /extra-hours/],
  ]) {
    await makeStudent(name, [[O.csen, S.lec, S.tut, S.lab], [O.phys, S.physLec]], extra);
    assert.equal((await post('advisor', name, 'ready')).status, 200);
    const res = await post('advisor', name, 'process');
    assert.equal(res.status, 409);
    assert.match(res.body.message, pattern);
    assert.equal((await dbSchedule(name)).status, 'ready_for_student_review');
    // resolved -> processing works
    await StudentProfile.collection.updateOne({ _id: students[name].profile }, { $set: { pendingRequestTypes: [] } });
    assert.equal((await post('advisor', name, 'process')).status, 200);
  }
  // when the request collection exists, a pending document blocks too (reqs 83-90 shape is assumed)
  await makeStudent('pendingColl', [[O.csen, S.lec, S.tut, S.lab], [O.phys, S.physLec]]);
  assert.equal((await post('advisor', 'pendingColl', 'ready')).status, 200);
  const requests = mongoose.connection.db.collection('slotchangerequests');
  await requests.insertOne({ studentProfile: students.pendingColl.profile, status: 'Pending' });
  const res = await post('advisor', 'pendingColl', 'process');
  assert.equal(res.status, 409);
  assert.match(res.body.message, /slot-change request/);
  await requests.updateMany({}, { $set: { status: 'Approved' } });
  assert.equal((await post('advisor', 'pendingColl', 'process')).status, 200);
  await makeStudent('pendingHoursCollection', [[O.csen, S.lec, S.tut, S.lab], [O.phys, S.physLec]]);
  assert.equal((await post('advisor', 'pendingHoursCollection', 'ready')).status, 200);
  await mongoose.connection.db.collection('extrahoursrequests').insertOne({
    studentProfile: students.pendingHoursCollection.profile, status: 'Awaiting Payment Choice',
  });
  const pendingHours = await post('advisor', 'pendingHoursCollection', 'process');
  assert.equal(pendingHours.status, 409);
  assert.match(pendingHours.body.message, /extra-hours approval\/payment choice/);
});

test('Req 81: blocking issues also stop processing (state re-validated)', async () => {
  await makeStudent('drift', [[O.csen, S.lec, S.tut, S.lab], [O.phys, S.physLec]]);
  assert.equal((await post('advisor', 'drift', 'ready')).status, 200);
  await mongoose.connection.db.collection('courseofferings').updateOne({ _id: O.phys }, { $set: { published: false } });
  const res = await post('advisor', 'drift', 'process');
  assert.equal(res.status, 409);
  assert.ok(res.body.data.validation.groups.some((g) => g.type === 'unpublished_offering'));
  await mongoose.connection.db.collection('courseofferings').updateOne({ _id: O.phys }, { $set: { published: true } });
});

test('wrong role, bad IDs and unknown students', async () => {
  for (const role of ['normal-student', 'advising-student', 'administrator']) {
    for (const [method, action] of [['get', 'validation'], ['post', 'ready'], ['post', 'process'], ['post', 'reopen']]) {
      const res = await as(role)(request(app)[method](url('good', action))).send({ reason: 'x' });
      assert.equal(res.status, 403, `${role} ${action}`);
    }
  }
  assert.equal((await request(app).get(url('good', 'validation'))).status, 401);
  assert.equal((await as('advisor')(request(app).get(`${BASE}/nope/validation`))).status, 400);
  assert.equal((await as('advisor')(request(app).get(`${BASE}/${oid()}/validation`))).status, 404);
  assert.equal((await as('advisor')(request(app).post(`${BASE}/${oid()}/ready`))).status, 404);
  assert.equal(await Schedule.countDocuments({ status: 'ready_for_student_review' }) > 0, true);
  assert.equal(await StudentSchedule.countDocuments({}) > 0, true);
});
