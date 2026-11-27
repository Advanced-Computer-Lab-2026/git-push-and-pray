// Req 64: an Advisor requests removal of a mandatory course with a category and a reason.
// Integration test (needs MONGODB_URI) on its own throw-away database (guc_test_*).
// Minimal seed standing in for reqs 60/61/63 (course records that make courses mandatory, transcript results).
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import dns from 'node:dns';
import mongoose from 'mongoose';
import request from 'supertest';
import app from '../src/app.js';
import { env } from '../src/config/env.js';
import RemovalRequest from '../src/models/RemovalRequest.js';

const oid = () => new mongoose.Types.ObjectId();
const BASE = '/api/advisor-courses';
const as = (role) => (req) => req.set('x-role', role);
const ADVISOR_ID = '64f000000000000000000001'; // the id used by the test identity

const termId = oid();
const course = (code, creditHours = 6) => ({ _id: oid(), code, codeKey: code.toLowerCase(), name: `${code} name`, creditHours });
const C = { csen101: course('CSEN 101'), csen102: course('CSEN 102'), math101: course('MATH 101'), phys101: course('PHYS 101'), big: course('BIG 100', 160), hum: course('HUMA 101') };

const students = {};
async function makeStudent(name, { failed = [], unattended = [], passedBig = false, termCourses = [] } = {}) {
  const user = oid();
  const profile = oid();
  const db = mongoose.connection.db;
  await db.collection('users').insertOne({ _id: user, fullName: name, email: `${name}@student.guc.edu.eg`, role: 'advising-student' });
  await db.collection('studentprofiles').insertOne({ _id: profile, user, studentId: `55-${String(10000 + Object.keys(students).length)}`, studentType: 'Advising Student', major: 'CS', currentSemester: 5 });
  const records = [
    ...failed.map((c) => ({ course: c, reasons: ['failed'], grade: 30 })),
    ...unattended.map((c) => ({ course: c, reasons: ['unattended'], grade: null })),
  ];
  if (records.length) {
    await db.collection('courserecords').insertMany(records.map((r) => ({
      _id: oid(), student: profile, course: r.course._id, term: termId, attemptType: 'regular', gradePercentage: r.grade, mandatoryReasons: r.reasons,
    })));
  }
  if (passedBig) {
    await db.collection('enrollments').insertOne({ _id: oid(), student: user, course: C.big._id, term: termId, groupNumber: 1, status: 'completed', grade: 'A' });
  }
  if (termCourses.length) {
    await db.collection('studentschedules').insertOne({
      _id: oid(), student: user, studentProfile: profile, termId, term: { academicYear: '2026/2027', season: 'Spring' }, groupNumber: 'Advising', status: 'Draft',
      courses: termCourses.map((code) => ({ courseCode: code, courseName: code, creditHours: 6, slots: [] })),
    });
  }
  students[name] = { user, profile };
  return students[name];
}
const url = (name) => `${BASE}/${students[name].user}/removal-requests`;
const submit = (name, body, role = 'advisor') => as(role)(request(app).post(url(name))).send(body);
const makeup = (c, makeupType = 'first-makeup', reason = 'Eligible for the makeup exam') => ({ courseId: String(c._id), category: 'makeup_eligibility', makeupType, reason });
const deferral = (c, reason = 'Deferral needed') => ({ courseId: String(c._id), category: 'deferral', reason });

before(async () => {
  assert.ok(env.mongoDbName.startsWith('guc_test_'), 'refusing to run outside a guc_test_ database');
  if (env.mongoDnsServers.length > 0) dns.setServers(env.mongoDnsServers);
  await mongoose.connect(env.mongoUri, { dbName: env.mongoDbName, serverSelectionTimeoutMS: 15000 });
  await mongoose.connection.dropDatabase();
  await RemovalRequest.init(); // builds the partial unique index
  const db = mongoose.connection.db;
  await db.collection('academicterms').insertOne({ _id: termId, academicYear: '2025/2026', season: 'Spring' });
  await db.collection('courses').insertMany(Object.values(C));
  await makeStudent('oneFailed', { failed: [C.csen101], unattended: [C.phys101] }); // second makeup allowed (1 failed)
  await makeStudent('threeFailed', { failed: [C.csen101, C.csen102, C.math101] }); // second makeup not allowed
  await makeStudent('manyHours', { failed: [C.csen101], passedBig: true }); // >157 hours
  await makeStudent('restrictedPair', { failed: [C.csen101], termCourses: ['MATH 101'] }); // CS + Math same term
  await makeStudent('plain', { failed: [C.csen101], termCourses: ['CSEN 102'] }); // neither condition
  await makeStudent('sameSubject', { failed: [C.csen101], termCourses: ['HUMA 101'] });
  await makeStudent('race', { failed: [C.csen101] });
});

after(async () => {
  if (env.mongoDbName.startsWith('guc_test_')) await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

test('valid first makeup request is saved as Pending with all fields', async () => {
  const res = await submit('oneFailed', makeup(C.csen101));
  assert.equal(res.status, 201, res.text);
  assert.equal(res.body.data.status, 'Pending');
  const docs = await mongoose.connection.db.collection('removalrequests').find({ student: students.oneFailed.profile }).toArray();
  assert.equal(docs.length, 1);
  const doc = docs[0];
  assert.equal(String(doc.course), String(C.csen101._id));
  assert.equal(String(doc.advisor), ADVISOR_ID);
  assert.equal(doc.category, 'makeup_eligibility');
  assert.equal(doc.makeupType, 'first-makeup');
  assert.equal(doc.reason, 'Eligible for the makeup exam');
  assert.equal(doc.status, 'Pending');
  assert.ok(doc.createdAt instanceof Date);
  // Req 52: the student now shows up under the "Mandatory Course Removal" pending-request filter.
  const profile = await mongoose.connection.db.collection('studentprofiles').findOne({ _id: students.oneFailed.profile });
  assert.deepEqual(profile.pendingRequestTypes, ['Mandatory Course Removal']);
});

test('duplicate Pending request for the same student + course is rejected; the list shows Pending', async () => {
  const again = await submit('oneFailed', makeup(C.csen101, 'second-makeup'));
  assert.equal(again.status, 409);
  assert.match(again.body.message, /pending/i);
  assert.equal(await RemovalRequest.countDocuments({ student: students.oneFailed.profile }), 1);
  const list = await as('advisor')(request(app).get(url('oneFailed')));
  assert.equal(list.status, 200);
  assert.deepEqual(list.body.data.requests.map((r) => r.status), ['Pending']);
  // once it is no longer pending, a new request is possible
  await RemovalRequest.updateMany({ student: students.oneFailed.profile }, { $set: { status: 'Rejected' } });
  assert.equal((await submit('oneFailed', makeup(C.csen101, 'second-makeup'))).status, 201, 'one failed course: second makeup allowed');
});

test('second makeup is refused when the student has more than two failed courses', async () => {
  const res = await submit('threeFailed', makeup(C.csen101, 'second-makeup'));
  assert.equal(res.status, 422);
  assert.match(res.body.message, /one or two failed courses; the student has 3/);
  assert.equal(await RemovalRequest.countDocuments({ student: students.threeFailed.profile }), 0);
  assert.equal((await submit('threeFailed', makeup(C.csen101, 'first-makeup'))).status, 201, 'first makeup is always allowed');
});

test('deferral: allowed with >157 hours or a restricted CS/Math/Physics pair, otherwise refused', async () => {
  const hours = await submit('manyHours', deferral(C.csen101));
  assert.equal(hours.status, 201, hours.text);
  assert.equal(hours.body.data.category, 'deferral');
  assert.equal(hours.body.data.makeupType, null);
  assert.equal((await submit('restrictedPair', deferral(C.csen101))).status, 201);
  for (const name of ['plain', 'sameSubject']) {
    const res = await submit(name, deferral(C.csen101));
    assert.equal(res.status, 422, name);
    assert.match(res.body.message, /more than 157 hours/);
    assert.equal(await RemovalRequest.countDocuments({ student: students[name].profile }), 0);
  }
});

test('input validation: empty reason, bad ids, bad category, missing makeup type', async () => {
  for (const reason of [undefined, '', '   ', 5]) {
    const body = { ...makeup(C.phys101), reason };
    assert.equal((await submit('plain', body)).status, 400, String(reason));
  }
  assert.equal((await submit('plain', { ...makeup(C.csen101), reason: 'x'.repeat(1001) })).status, 400);
  assert.equal((await submit('plain', { ...makeup(C.csen101), courseId: 'nope' })).status, 400);
  assert.equal((await submit('plain', { ...makeup(C.csen101), category: 'other' })).status, 400);
  assert.equal((await submit('plain', { courseId: String(C.csen101._id), category: 'makeup_eligibility', reason: 'r' })).status, 400);
  assert.equal((await submit('plain', { ...makeup(C.csen101), makeupType: 'third-makeup' })).status, 400);
  assert.equal((await as('advisor')(request(app).post(`${BASE}/nope/removal-requests`).send(makeup(C.csen101)))).status, 400);
  assert.equal((await as('advisor')(request(app).post(`${BASE}/${oid()}/removal-requests`).send(makeup(C.csen101)))).status, 404);
  assert.equal(await RemovalRequest.countDocuments({ student: students.plain.profile }), 0);
});

test('a course that is not currently mandatory for the student is refused', async () => {
  const res = await submit('plain', makeup(C.math101));
  assert.equal(res.status, 409);
  assert.match(res.body.message, /not currently mandatory/);
  // unknown course id
  assert.equal((await submit('plain', makeup({ _id: oid() }))).status, 409);
  assert.equal(await RemovalRequest.countDocuments({ student: students.plain.profile }), 0);
});

test('unattended mandatory courses can be requested too', async () => {
  await RemovalRequest.updateMany({ student: students.oneFailed.profile }, { $set: { status: 'Rejected' } });
  assert.equal((await submit('oneFailed', makeup(C.phys101))).status, 201);
});

test('simultaneous duplicates: exactly one is saved', async () => {
  const results = await Promise.all([1, 2, 3].map(() => submit('race', makeup(C.csen101))));
  assert.deepEqual(results.map((r) => r.status).sort(), [201, 409, 409]);
  assert.equal(await RemovalRequest.countDocuments({ student: students.race.profile, status: 'Pending' }), 1);
});

test('only the Advisor role may request (coordinator, students, administrator refused; no token = 401)', async () => {
  for (const role of ['coordinator', 'normal-student', 'advising-student', 'administrator']) {
    assert.equal((await submit('plain', makeup(C.csen101), role)).status, 403, role);
    assert.equal((await as(role)(request(app).get(url('plain')))).status, 403, role);
  }
  assert.equal((await request(app).post(url('plain')).send(makeup(C.csen101))).status, 401);
  assert.equal(await RemovalRequest.countDocuments({ student: students.plain.profile }), 0);
});
