import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import dns from 'node:dns';
import mongoose from 'mongoose';
import request from 'supertest';
import app from '../src/app.js';
import { env } from '../src/config/env.js';
import { createMockToken } from '../src/middleware/authMiddleware.js';
import AcademicTerm from '../src/models/AcademicTerm.js';
import Course from '../src/models/Course.js';
import Enrollment from '../src/models/Enrollment.js';
import ExtraHoursRequest from '../src/models/ExtraHoursRequest.js';
import Schedule from '../src/models/Schedule.js';
import SlotChangeRequest from '../src/models/SlotChangeRequest.js';
import StudentProfile from '../src/models/StudentProfile.js';
import StudentSchedulingPreference from '../src/models/StudentSchedulingPreference.js';
import User from '../src/models/User.js';
import CourseRecord from '../src/models/view_advisor_failed_unattended_courses_course_record_model.js';

const oid = () => new mongoose.Types.ObjectId();
const asUser = (payload) => (req) =>
  req.set('Authorization', `Bearer ${createMockToken(payload)}`);

const db = {};

before(async () => {
  assert.ok(env.mongoDbName.startsWith('guc_test_'), 'refusing to run outside a guc_test_ database');
  if (env.mongoDnsServers.length > 0) dns.setServers(env.mongoDnsServers);
  await mongoose.connect(env.mongoUri, { dbName: env.mongoDbName, serverSelectionTimeoutMS: 15000 });
  await mongoose.connection.dropDatabase();

  const pastTerm = await AcademicTerm.create({ academicYear: '2025/2026', season: 'Spring', status: 'Completed' });
  const activeTerm = await AcademicTerm.create({
    academicYear: '2026/2027',
    season: 'Spring',
    status: 'Active',
    dates: { advisingDeadline: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000) },
  });

  const c1 = await Course.create({
    code: 'CSEN 102', codeKey: 'csen 102', name: 'Intro to CS', creditHours: 6, courseType: 'core',
    faculty: 'MET', major: 'All', recommendedSemester: 1, offeringSeasons: ['Winter', 'Spring'], prerequisites: [],
  });
  const c2 = await Course.create({
    code: 'CSEN 301', codeKey: 'csen 301', name: 'Data Structures', creditHours: 6, courseType: 'core',
    faculty: 'CS', major: 'CS', recommendedSemester: 3, offeringSeasons: ['Winter', 'Spring'], prerequisites: ['CSEN 102'],
  });
  const c3 = await Course.create({
    code: 'CSEN 602', codeKey: 'csen 602', name: 'Operating Systems', creditHours: 4, courseType: 'core',
    faculty: 'CS', major: 'CS', recommendedSemester: 6, offeringSeasons: ['Spring'], prerequisites: ['CSEN 301'],
  });

  const [advisor1, coord, admin, normStudent, inactiveAdvisor, sCritical, sHigh, sLow] = await User.insertMany([
    { _id: oid(), fullName: 'Advisor Risk 1', email: 'adv1.risk@guc.edu.eg', role: 'advisor', accountStatus: 'active', advisingStatus: 'active', passwordHash: 'x' },
    { _id: oid(), fullName: 'Coord Risk', email: 'coord.risk@guc.edu.eg', role: 'coordinator', accountStatus: 'active', passwordHash: 'x' },
    { _id: oid(), fullName: 'Admin Risk', email: 'admin.risk@guc.edu.eg', role: 'administrator', accountStatus: 'active', passwordHash: 'x' },
    { _id: oid(), fullName: 'Normal Risk', email: 'norm.risk@student.guc.edu.eg', role: 'normal-student', accountStatus: 'active', passwordHash: 'x' },
    { _id: oid(), fullName: 'Inactive Adv', email: 'inact.risk@guc.edu.eg', role: 'advisor', accountStatus: 'inactive', passwordHash: 'x' },
    { _id: oid(), fullName: 'Critical Student', email: 'crit.risk@student.guc.edu.eg', role: 'advising-student', accountStatus: 'active', passwordHash: 'x' },
    { _id: oid(), fullName: 'High Risk Student', email: 'high.risk@student.guc.edu.eg', role: 'advising-student', accountStatus: 'active', passwordHash: 'x' },
    { _id: oid(), fullName: 'Healthy Low Student', email: 'low.risk@student.guc.edu.eg', role: 'advising-student', accountStatus: 'active', passwordHash: 'x' },
  ]);

  const [pCrit, pHigh, pLow] = await StudentProfile.insertMany([
    {
      user: sCritical._id, studentId: '52-92001', studentType: 'Advising Student', major: 'CS', faculty: 'MET',
      currentSemester: 8, gpa: 3.92, academicStanding: 'Probation', consecutiveProbationSemesters: 2,
      advisor: advisor1._id, graduatingWithinYear: true,
    },
    {
      user: sHigh._id, studentId: '55-92002', studentType: 'Advising Student', major: 'CS', faculty: 'MET',
      currentSemester: 5, gpa: 2.95, academicStanding: 'Good Standing', consecutiveProbationSemesters: 0,
      advisor: advisor1._id,
    },
    {
      user: sLow._id, studentId: '58-92003', studentType: 'Advising Student', major: 'DMET', faculty: 'MET',
      currentSemester: 2, gpa: 1.4, academicStanding: 'Good Standing', consecutiveProbationSemesters: 0,
    },
  ]);

  // Critical student: failed CSEN 301 + awaiting extra hours payment
  await Enrollment.create({ student: sCritical._id, course: c1._id, term: pastTerm._id, groupNumber: 1, status: 'completed', grade: 'B' });
  await CourseRecord.create({ student: pCrit._id, course: c2._id, term: pastTerm._id, attemptType: 'regular', gradePercentage: 40, mandatoryReasons: ['failed'] });

  // High student: failed CSEN 301 (blocks CSEN 602), awaiting payment choice, pending slot-change request
  await Enrollment.create({ student: sHigh._id, course: c1._id, term: pastTerm._id, groupNumber: 1, status: 'completed', grade: 'B+' });
  await CourseRecord.create({ student: pHigh._id, course: c2._id, term: pastTerm._id, attemptType: 'regular', gradePercentage: 38, mandatoryReasons: ['failed'] });
  await ExtraHoursRequest.create({
    student: sHigh._id,
    studentProfile: pHigh._id,
    term: activeTerm._id,
    advisor: advisor1._id,
    requestedCourses: [{ course: c3._id, code: 'CSEN 602', creditHours: 4, pricePerHour: 100, subtotal: 400 }],
    totalHours: 4,
    totalCost: 400,
    coordinatorDecision: 'Approved',
    status: 'Awaiting Payment Choice',
  });
  const highSched = await Schedule.create({
    student: pHigh._id,
    term: activeTerm._id,
    status: 'Draft',
    entries: [],
  });
  const slotChange = await SlotChangeRequest.create({
    student: sHigh._id,
    studentProfile: pHigh._id,
    schedule: highSched._id,
    term: activeTerm._id,
    courseCode: 'CSEN 102',
    componentType: 'tutorial',
    currentSlot: { type: 'tutorial', groupNumber: 'T1', day: 'Monday', startTime: '08:30', endTime: '10:00' },
    status: 'Pending',
  });

  // Low student: processed schedule, submitted preferences, completed intro
  await Enrollment.create({ student: sLow._id, course: c1._id, term: pastTerm._id, groupNumber: 1, status: 'completed', grade: 'A+' });
  await Schedule.create({ student: pLow._id, term: activeTerm._id, status: 'Processed', entries: [] });
  await StudentSchedulingPreference.create({ student: sLow._id, status: 'submitted' });

  db.advisor1 = advisor1;
  db.coord = coord;
  db.admin = admin;
  db.normStudent = normStudent;
  db.inactiveAdvisor = inactiveAdvisor;
  db.sCritical = sCritical;
  db.sHigh = sHigh;
  db.sLow = sLow;
  db.pHigh = pHigh;
  db.slotChange = slotChange;
});

after(async () => {
  try {
    if (env.mongoDbName.startsWith('guc_test_') && mongoose.connection.readyState === 1) {
      await mongoose.connection.dropDatabase();
    }
  } finally {
    await mongoose.disconnect();
  }
});

test('GET /api/risk returns ranked advising students and supports filters, search, and pagination', async () => {
  const staff = asUser({ _id: String(db.advisor1._id), role: 'advisor', accountStatus: 'active', advisingStatus: 'active', fullName: 'Advisor Risk 1' });
  const res = await staff(request(app).get('/api/risk?limit=2&page=1'));
  assert.equal(res.status, 200);
  const { items, pagination } = res.body.data;
  assert.equal(pagination.total, 3);
  assert.equal(items.length, 2);
  assert.ok(items[0].score >= items[1].score);
  assert.equal(items[0].level, 'Critical');

  // My students filter (`advisorId=me`) excludes unassigned DMET student
  const mine = await staff(request(app).get('/api/risk?advisorId=me'));
  assert.equal(mine.status, 200);
  assert.equal(mine.body.data.pagination.total, 2);

  // Search by studentId
  const searched = await staff(request(app).get('/api/risk?search=58-92003'));
  assert.equal(searched.status, 200);
  assert.equal(searched.body.data.items.length, 1);
  assert.equal(searched.body.data.items[0].level, 'Low');
});

test('GET /api/risk/summary returns accurate level counts and top signals', async () => {
  const res = await asUser({ _id: String(db.coord._id), role: 'coordinator', accountStatus: 'active' })(
    request(app).get('/api/risk/summary'),
  );
  assert.equal(res.status, 200);
  assert.equal(res.body.data.totalStudents, 3);
  assert.equal(res.body.data.byLevel.Critical, 1);
  assert.equal(res.body.data.byLevel.Low, 1);
  assert.ok(res.body.data.topSignals.length >= 1);
});

test('GET /api/risk/summary?level= focuses signals on one level but keeps every level count', async () => {
  const coord = asUser({ _id: String(db.coord._id), role: 'coordinator', accountStatus: 'active' });
  const low = await coord(request(app).get('/api/risk/summary?level=Low'));
  assert.equal(low.status, 200);
  assert.equal(low.body.data.level, 'Low');
  assert.equal(low.body.data.totalStudents, 3);
  assert.equal(low.body.data.focusedStudents, 1);
  assert.equal(low.body.data.byLevel.Critical, 1);

  const critical = await coord(request(app).get('/api/risk/summary?level=critical'));
  assert.equal(critical.body.data.level, 'Critical');
  assert.equal(critical.body.data.focusedStudents, 1);
  assert.ok(critical.body.data.topSignals.every((sig) => sig.count <= 1));
});

test('Resolving a pending slot-change request decreases the student risk score', async () => {
  const coord = asUser({ _id: String(db.coord._id), role: 'coordinator', accountStatus: 'active' });
  const before = await coord(request(app).get(`/api/risk/${db.sHigh._id}`));
  assert.equal(before.status, 200);
  const beforeScore = before.body.data.score;

  await SlotChangeRequest.updateOne({ _id: db.slotChange._id }, { $set: { status: 'Approved' } });

  const afterRes = await coord(request(app).get(`/api/risk/${db.sHigh._id}`));
  assert.equal(afterRes.status, 200);
  assert.ok(afterRes.body.data.score < beforeScore);
});

test('POST /api/risk/:studentId/review stores acknowledgement note & snooze without changing score', async () => {
  const advisor = asUser({ _id: String(db.advisor1._id), role: 'advisor', accountStatus: 'active', advisingStatus: 'active', fullName: 'Advisor Risk 1' });
  const before = await advisor(request(app).get(`/api/risk/${db.sCritical._id}`));
  const snoozeDate = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString();

  const res = await advisor(request(app).post(`/api/risk/${db.sCritical._id}/review`)).send({
    note: 'Scheduled advising check-in on Thursday.',
    snoozeUntil: snoozeDate,
  });
  assert.equal(res.status, 200);
  assert.equal(res.body.data.score, before.body.data.score);
  assert.equal(res.body.data.level, before.body.data.level);
  assert.equal(res.body.data.review.note, 'Scheduled advising check-in on Thursday.');
  assert.equal(res.body.data.review.snoozed, true);
  assert.equal(res.body.data.review.reviewerName, 'Advisor Risk 1');
});

test('Students, normal students, inactive accounts, and unauthenticated requests are blocked; admin is read-only', async () => {
  assert.equal((await request(app).get('/api/risk')).status, 401);

  for (const role of ['advising-student', 'normal-student']) {
    const uid = role === 'advising-student' ? db.sLow._id : db.normStudent._id;
    const caller = asUser({ _id: String(uid), role, accountStatus: 'active' });
    assert.equal((await caller(request(app).get('/api/risk'))).status, 403);
    assert.equal((await caller(request(app).get('/api/risk/summary'))).status, 403);
    assert.equal((await caller(request(app).get(`/api/risk/${db.sCritical._id}`))).status, 403);
    assert.equal((await caller(request(app).post(`/api/risk/${db.sCritical._id}/review`)).send({ note: 'nope' })).status, 403);
  }

  // Inactive advisor -> 403
  assert.equal(
    (await asUser({ _id: String(db.inactiveAdvisor._id), role: 'advisor', accountStatus: 'inactive' })(request(app).get('/api/risk'))).status,
    403,
  );

  // Administrator -> read-only (GET 200, POST /review 403)
  const admin = asUser({ _id: String(db.admin._id), role: 'administrator', accountStatus: 'active' });
  assert.equal((await admin(request(app).get('/api/risk'))).status, 200);
  assert.equal((await admin(request(app).post(`/api/risk/${db.sCritical._id}/review`)).send({ note: 'admin' })).status, 403);
});
