// Req 63: Advisor / Coordinator selects mandatory courses in a student's draft schedule,
// respecting credit-hour allowances, probation reductions (GPA >= 3.70 => 25% less rounded up),
// approved removal exclusions, mandatory-first ordering, extra-hours unlocks, and defensive Req 60 fields.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import dns from 'node:dns';
import mongoose from 'mongoose';
import request from 'supertest';
import app from '../src/app.js';
import { env } from '../src/config/env.js';
import CourseOffering from '../src/models/CourseOffering.js';
import Schedule from '../src/models/Schedule.js';
import { calculateCreditAllowance, getStandardAllowanceForSemester } from '../src/utils/creditHours.js';

const oid = () => new mongoose.Types.ObjectId();
const as = (role) => (req) => req.set('x-role', role);

const termId = oid();
const c = {
  m1: { _id: oid(), code: 'CSEN 401', codeKey: 'csen 401', name: 'Mandatory One', creditHours: 8, courseType: 'Core' },
  m2: { _id: oid(), code: 'CSEN 402', codeKey: 'csen 402', name: 'Mandatory Two', creditHours: 8, courseType: 'Core' },
  m3: { _id: oid(), code: 'CSEN 403', codeKey: 'csen 403', name: 'Mandatory Three', creditHours: 8, courseType: 'Core' },
  mRemoved: { _id: oid(), code: 'PHYS 201', codeKey: 'phys 201', name: 'Approved Removed Mandatory', creditHours: 6, courseType: 'Core' },
  elective: { _id: oid(), code: 'HUMA 301', codeKey: 'huma 301', name: 'Elective Humanities', creditHours: 4, courseType: 'Elective' },
  bachelor: { _id: oid(), code: 'BACH 800', codeKey: 'bach 800', name: 'Bachelor Project', creditHours: 8, courseType: 'Core' },
};

const slotM1 = {
  _id: oid(),
  componentType: 'lecture',
  groupNumber: '1',
  day: 'Monday',
  startTime: '08:30',
  endTime: '10:00',
  location: 'H2',
  capacity: 25,
  assignedStudentsCount: 1,
};

const offerings = {
  m1: { _id: oid(), course: c.m1._id, term: termId, published: true, slots: [slotM1] },
  m2: { _id: oid(), course: c.m2._id, term: termId, published: true, slots: [] },
  m3: { _id: oid(), course: c.m3._id, term: termId, published: true, slots: [] },
  elective: { _id: oid(), course: c.elective._id, term: termId, published: true, slots: [] },
};

const students = {
  sem8Full: { userId: oid(), profileId: oid(), studentId: '59-10001' },       // sem 8 -> 24 hrs (3*8 fills 24)
  sem8Extra: { userId: oid(), profileId: oid(), studentId: '59-10002' },      // sem 8 + 4 paid extra hrs -> 28 hrs
  probationHigh: { userId: oid(), profileId: oid(), studentId: '59-10003' },  // sem 8, Probation, GPA 3.80 -> ceil(24*0.75) = 18 hrs
  withRemoval: { userId: oid(), profileId: oid(), studentId: '59-10004' },    // has Approved RemovalRequest for mRemoved
  withBp: { userId: oid(), profileId: oid(), studentId: '59-10005' },         // Req 60 defensive bachelorProject fields populated
};

before(async () => {
  assert.ok(env.mongoDbName.startsWith('guc_test_'), 'refusing to run outside a guc_test_ database');
  if (env.mongoDnsServers.length > 0) dns.setServers(env.mongoDnsServers);
  await mongoose.connect(env.mongoUri, { dbName: env.mongoDbName, serverSelectionTimeoutMS: 15000 });
  await mongoose.connection.dropDatabase();

  const db = mongoose.connection.db;
  await db.collection('academicterms').insertOne({
    _id: termId,
    academicYear: '2025/2026',
    season: 'Spring',
    status: 'Active',
  });
  await db.collection('courses').insertMany(Object.values(c));
  await db.collection('courseofferings').insertMany(Object.values(offerings));

  await db.collection('users').insertMany([
    { _id: students.sem8Full.userId, fullName: 'Sem8 Student', email: 'sem8@student.guc.edu.eg', role: 'advising-student' },
    { _id: students.sem8Extra.userId, fullName: 'Extra Student', email: 'extra@student.guc.edu.eg', role: 'advising-student' },
    { _id: students.probationHigh.userId, fullName: 'Probation Student', email: 'prob@student.guc.edu.eg', role: 'advising-student' },
    { _id: students.withRemoval.userId, fullName: 'Removal Student', email: 'rem@student.guc.edu.eg', role: 'advising-student' },
    { _id: students.withBp.userId, fullName: 'Bachelor Student', email: 'bp@student.guc.edu.eg', role: 'advising-student' },
  ]);

  await db.collection('studentprofiles').insertMany([
    { _id: students.sem8Full.profileId, user: students.sem8Full.userId, studentId: students.sem8Full.studentId, studentType: 'Advising Student', major: 'CS', currentSemester: 8, gpa: 2.4, academicStanding: 'Good Standing' },
    { _id: students.sem8Extra.profileId, user: students.sem8Extra.userId, studentId: students.sem8Extra.studentId, studentType: 'Advising Student', major: 'CS', currentSemester: 8, gpa: 2.9, academicStanding: 'Good Standing' },
    { _id: students.probationHigh.profileId, user: students.probationHigh.userId, studentId: students.probationHigh.studentId, studentType: 'Advising Student', major: 'CS', currentSemester: 8, gpa: 3.8, academicStanding: 'Probation' },
    { _id: students.withRemoval.profileId, user: students.withRemoval.userId, studentId: students.withRemoval.studentId, studentType: 'Advising Student', major: 'CS', currentSemester: 5, gpa: 2.5, academicStanding: 'Good Standing', approvedMandatoryCourseRemovals: [] },
    { _id: students.withBp.profileId, user: students.withBp.userId, studentId: students.withBp.studentId, studentType: 'Advising Student', major: 'CS', currentSemester: 8, gpa: 3.1, academicStanding: 'Good Standing' },
  ]);

  await db.collection('courserecords').insertMany([
    // sem8Full: 3 mandatory courses totaling 24 hrs
    { _id: oid(), student: students.sem8Full.profileId, course: c.m1._id, term: termId, attemptType: 'regular', gradePercentage: 25, mandatoryReasons: ['failed'] },
    { _id: oid(), student: students.sem8Full.profileId, course: c.m2._id, term: termId, attemptType: 'regular', gradePercentage: 30, mandatoryReasons: ['failed'] },
    { _id: oid(), student: students.sem8Full.profileId, course: c.m3._id, term: termId, attemptType: 'regular', gradePercentage: null, mandatoryReasons: ['unattended'] },
    // sem8Extra: same 3 mandatory courses (24 hrs) + 4 extra approved paid hrs
    { _id: oid(), student: students.sem8Extra.profileId, course: c.m1._id, term: termId, attemptType: 'regular', gradePercentage: 25, mandatoryReasons: ['failed'] },
    { _id: oid(), student: students.sem8Extra.profileId, course: c.m2._id, term: termId, attemptType: 'regular', gradePercentage: 30, mandatoryReasons: ['failed'] },
    { _id: oid(), student: students.sem8Extra.profileId, course: c.m3._id, term: termId, attemptType: 'regular', gradePercentage: null, mandatoryReasons: ['unattended'] },
    // probationHigh: 3 mandatory courses (24 hrs), limit is 18 hrs
    { _id: oid(), student: students.probationHigh.profileId, course: c.m1._id, term: termId, attemptType: 'regular', gradePercentage: 25, mandatoryReasons: ['failed'] },
    { _id: oid(), student: students.probationHigh.profileId, course: c.m2._id, term: termId, attemptType: 'regular', gradePercentage: 30, mandatoryReasons: ['failed'] },
    { _id: oid(), student: students.probationHigh.profileId, course: c.m3._id, term: termId, attemptType: 'regular', gradePercentage: null, mandatoryReasons: ['unattended'] },
    // withRemoval: m1 failed + mRemoved failed (with Approved removal request)
    { _id: oid(), student: students.withRemoval.profileId, course: c.m1._id, term: termId, attemptType: 'regular', gradePercentage: 25, mandatoryReasons: ['failed'] },
    { _id: oid(), student: students.withRemoval.profileId, course: c.mRemoved._id, term: termId, attemptType: 'regular', gradePercentage: 20, mandatoryReasons: ['failed'] },
    // withBp: m1 + m2 failed (16 hrs) + bachelorProjectCourse 8 hrs => 24 hrs total
    { _id: oid(), student: students.withBp.profileId, course: c.m1._id, term: termId, attemptType: 'regular', gradePercentage: 25, mandatoryReasons: ['failed'] },
    { _id: oid(), student: students.withBp.profileId, course: c.m2._id, term: termId, attemptType: 'regular', gradePercentage: 30, mandatoryReasons: ['failed'] },
  ]);

  await db.collection('extrahoursrequests').insertOne({
    _id: oid(),
    student: students.sem8Extra.userId,
    studentProfile: students.sem8Extra.profileId,
    academicTerm: termId,
    totalHours: 4,
    pricePerHour: 1500,
    totalAmount: 6000,
    coordinatorDecision: 'approved',
    status: 'Paid',
  });

  await db.collection('removalrequests').insertOne({
    _id: oid(),
    student: students.withRemoval.profileId,
    course: c.mRemoved._id,
    advisor: oid(),
    category: 'deferral',
    reason: 'Approved deferral.',
    status: 'Approved',
    responseNote: 'Approved',
    reviewedAt: new Date(),
  });

  await db.collection('schedules').insertOne({
    _id: oid(),
    student: students.withBp.profileId,
    term: termId,
    status: 'draft',
    bachelorProjectCourse: c.bachelor._id,
    bachelorProjectHours: 8,
    mandatoryCourses: [],
    entries: [],
  });
});

after(async () => {
  if (env.mongoDbName.startsWith('guc_test_')) await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

test('Unit: calculateCreditAllowance follows semester table and probation GPA >= 3.70 rule (25% less rounded up)', () => {
  assert.equal(getStandardAllowanceForSemester(3), 34);
  assert.equal(getStandardAllowanceForSemester(4), 34);
  assert.equal(getStandardAllowanceForSemester(5), 30);
  assert.equal(getStandardAllowanceForSemester(6), 30);
  assert.equal(getStandardAllowanceForSemester(7), 28);
  assert.equal(getStandardAllowanceForSemester(8), 24);
  assert.equal(getStandardAllowanceForSemester(10), 24);

  // Probation with GPA >= 3.70 -> Math.ceil(base * 0.75)
  assert.equal(calculateCreditAllowance({ currentSemester: 4, academicStanding: 'Probation', gpa: 3.70 }).standardAllowance, 26); // ceil(25.5)
  assert.equal(calculateCreditAllowance({ currentSemester: 5, academicStanding: 'Probation', gpa: 3.85 }).standardAllowance, 23); // ceil(22.5)
  assert.equal(calculateCreditAllowance({ currentSemester: 7, academicStanding: 'Probation', gpa: 3.90 }).standardAllowance, 21); // ceil(21)
  assert.equal(calculateCreditAllowance({ currentSemester: 8, academicStanding: 'Probation', gpa: 3.75 }).standardAllowance, 18); // ceil(18)

  // A recorded GPA takes precedence over the stored academic-standing label.
  assert.equal(calculateCreditAllowance({ currentSemester: 8, academicStanding: 'Probation', gpa: 3.69 }).standardAllowance, 24);
  assert.equal(calculateCreditAllowance({ currentSemester: 8, academicStanding: 'Good Standing', gpa: 3.95 }).standardAllowance, 18);

  // Probation students cannot use additional hours.
  const boosted = calculateCreditAllowance({ currentSemester: 8, academicStanding: 'Probation', gpa: 3.8 }, { approvedExtraHours: 4 });
  assert.equal(boosted.isProbationReduced, true);
  assert.equal(boosted.standardAllowance, 18);
  assert.equal(boosted.maxAllowedHours, 18);
});

test('Req 63: excludes Approved removal requests from mandatory selection', async () => {
  const res = await as('advisor')(request(app).get(`/api/advisor-courses/${students.withRemoval.studentId}/draft-selection`));
  assert.equal(res.status, 200, res.text);
  assert.deepEqual(res.body.data.mandatoryCandidates.map((x) => x.code), ['CSEN 401']);

  const blocked = await as('advisor')(
    request(app).put(`/api/advisor-courses/${students.withRemoval.studentId}/draft-selection/mandatory`),
  ).send({ courseIds: [String(c.m1._id), String(c.mRemoved._id)] });
  assert.equal(blocked.status, 409);
  assert.match(blocked.body.message, /approved removal/i);
});

test('Req 63: mandatory courses must be selected first, consume hours, and block non-mandatory when full unless extra hours exist', async () => {
  const url = `/api/advisor-courses/${students.sem8Full.studentId}/draft-selection`;

  // Before selecting mandatory courses, adding a non-mandatory course is blocked
  const earlyElective = await as('advisor')(request(app).post(`${url}/non-mandatory`)).send({ courseId: String(c.elective._id) });
  assert.equal(earlyElective.status, 409);
  assert.match(earlyElective.body.message, /mandatory courses must be selected before/i);

  // Select 2 of 3 mandatory courses (16 / 24 hrs): non-mandatory is still blocked while 8-hr mandatory course fits
  const partial = await as('advisor')(request(app).put(`${url}/mandatory`)).send({ courseIds: [String(c.m1._id), String(c.m2._id)] });
  assert.equal(partial.status, 200);
  assert.equal(partial.body.data.creditAllowance.mandatoryHours, 16);
  assert.equal(partial.body.data.creditAllowance.canAddNonMandatory, false);

  // Select all 3 mandatory courses (24 / 24 hrs): non-mandatory blocked due to full hours without extra hours
  const full = await as('advisor')(request(app).put(`${url}/mandatory`)).send({ courseIds: [String(c.m1._id), String(c.m2._id), String(c.m3._id)] });
  assert.equal(full.status, 200);
  assert.equal(full.body.data.creditAllowance.mandatoryConsumedAllAllowed, true);
  assert.equal(full.body.data.creditAllowance.canAddNonMandatory, false);

  const blockedElective = await as('advisor')(request(app).post(`${url}/non-mandatory`)).send({ courseId: String(c.elective._id) });
  assert.equal(blockedElective.status, 409);
  assert.match(blockedElective.body.message, /extra hours/i);

  // Extra hours case: sem8Extra has 24 standard + 4 approved paid extra hours = 28 maxAllowedHours
  const extraUrl = `/api/advisor-courses/${students.sem8Extra.studentId}/draft-selection`;
  const saveExtraMandatory = await as('coordinator')(request(app).put(`${extraUrl}/mandatory`)).send({
    courseIds: [String(c.m1._id), String(c.m2._id), String(c.m3._id)],
  });
  assert.equal(saveExtraMandatory.status, 200);
  assert.equal(saveExtraMandatory.body.data.creditAllowance.maxAllowedHours, 28);
  assert.equal(saveExtraMandatory.body.data.creditAllowance.canAddNonMandatory, true);

  const addElective = await as('coordinator')(request(app).post(`${extraUrl}/non-mandatory`)).send({ courseId: String(c.elective._id) });
  assert.equal(addElective.status, 201);
  assert.equal(addElective.body.data.creditAllowance.totalSelectedHours, 28);
  assert.equal(addElective.body.data.creditAllowance.remainingHours, 0);

  // Assign a slot seat to m1 on extra student draft, then remove m1 and confirm seat is released & hours drop
  await Schedule.updateOne(
    { student: students.sem8Extra.profileId, 'entries.course': c.m1._id },
    { $set: { 'entries.$.assignedSlots': [slotM1._id] } },
  );
  const removed = await as('advisor')(request(app).delete(`${extraUrl}/courses/${c.m1._id}`));
  assert.equal(removed.status, 200);
  assert.equal(removed.body.data.creditAllowance.totalSelectedHours, 20);
  const refreshedOffering = await CourseOffering.findById(offerings.m1._id).lean();
  assert.equal(refreshedOffering.slots[0].assignedStudentsCount, 0);
});

test('Req 63: enforces Probation GPA >= 3.70 reduced limit (18 hrs) and rejects exceeding it', async () => {
  const url = `/api/advisor-courses/${students.probationHigh.studentId}/draft-selection`;
  const view = await as('advisor')(request(app).get(url));
  assert.equal(view.status, 200);
  assert.equal(view.body.data.creditAllowance.isProbationReduced, true);
  assert.equal(view.body.data.creditAllowance.standardAllowance, 18);

  // Selecting 3*8 = 24 hrs exceeds 18 hr limit -> 409
  const tooMany = await as('advisor')(request(app).put(`${url}/mandatory`)).send({
    courseIds: [String(c.m1._id), String(c.m2._id), String(c.m3._id)],
  });
  assert.equal(tooMany.status, 409);
  assert.match(tooMany.body.message, /exceed.*18 hrs/i);

  // Selecting 2*8 = 16 hrs fits cleanly (leaving 2 hrs remaining, and third mandatory course needs 8 > 2 so canAddNonMandatory is false since 4 > 2)
  const ok = await as('advisor')(request(app).put(`${url}/mandatory`)).send({
    courseIds: [String(c.m1._id), String(c.m2._id)],
  });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.data.creditAllowance.totalSelectedHours, 16);
  assert.equal(ok.body.data.creditAllowance.remainingHours, 2);
});

test('Req 63: defensive Req 60 compatibility when bachelorProjectCourse/hours are populated vs absent', async () => {
  const url = `/api/advisor-courses/${students.withBp.studentId}/draft-selection`;
  const view = await as('advisor')(request(app).get(url));
  assert.equal(view.status, 200);
  assert.equal(view.body.data.bachelorProject.code, 'BACH 800');
  assert.equal(view.body.data.creditAllowance.bachelorProjectHours, 8);
  assert.equal(view.body.data.creditAllowance.remainingHours, 16); // 24 - 8

  const save = await as('advisor')(request(app).put(`${url}/mandatory`)).send({
    courseIds: [String(c.m1._id), String(c.m2._id)],
  });
  assert.equal(save.status, 200);
  assert.equal(save.body.data.creditAllowance.totalSelectedHours, 24); // 16 mandatory + 8 bachelor project
  assert.equal(save.body.data.creditAllowance.remainingHours, 0);
  assert.equal(save.body.data.creditAllowance.canAddNonMandatory, false);
});

test('Req 63: Advisor & Coordinator roles permitted; students & Administrator rejected; unauthenticated gets 401', async () => {
  const url = `/api/advisor-courses/${students.sem8Full.studentId}/draft-selection`;
  assert.equal((await request(app).get(url)).status, 401);
  for (const role of ['normal-student', 'advising-student', 'administrator']) {
    assert.equal((await as(role)(request(app).get(url))).status, 403, role);
    assert.equal((await as(role)(request(app).put(`${url}/mandatory`)).send({ courseIds: [] })).status, 403, role);
  }
});
