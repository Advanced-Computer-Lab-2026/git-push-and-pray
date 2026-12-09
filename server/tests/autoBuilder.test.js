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
import CourseOffering from '../src/models/CourseOffering.js';
import Enrollment from '../src/models/Enrollment.js';
import Schedule from '../src/models/Schedule.js';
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

  const pastTerm = await AcademicTerm.create({ academicYear: '2025/2026', season: 'Winter', status: 'Completed' });
  const activeTerm = await AcademicTerm.create({ academicYear: '2026/2027', season: 'Spring', status: 'Active' });

  const c102 = await Course.create({
    code: 'CSEN 102', codeKey: 'csen 102', name: 'Intro to CS', creditHours: 6, courseType: 'core',
    faculty: 'MET', major: 'All', recommendedSemester: 1, offeringSeasons: ['Winter', 'Spring'], prerequisites: [],
  });
  const c301 = await Course.create({
    code: 'CSEN 301', codeKey: 'csen 301', name: 'Data Structures', creditHours: 6, courseType: 'core',
    faculty: 'CS', major: 'CS', recommendedSemester: 3, offeringSeasons: ['Winter', 'Spring'], prerequisites: ['CSEN 102'],
  });
  const c501 = await Course.create({
    code: 'CSEN 501', codeKey: 'csen 501', name: 'Databases', creditHours: 6, courseType: 'core',
    faculty: 'CS', major: 'CS', recommendedSemester: 5, offeringSeasons: ['Winter', 'Spring'], prerequisites: ['CSEN 102'],
  });
  const c502 = await Course.create({
    code: 'CSEN 502', codeKey: 'csen 502', name: 'Theory of Computation', creditHours: 6, courseType: 'core',
    faculty: 'CS', major: 'CS', recommendedSemester: 5, offeringSeasons: ['Winter', 'Spring'], prerequisites: ['CSEN 102'],
  });

  const off301 = await CourseOffering.create({
    course: c301._id,
    term: activeTerm._id,
    academicYear: activeTerm.academicYear,
    published: true,
    slots: [
      { _id: oid(), componentType: 'lecture', groupNumber: 'L1', day: 'Saturday', startTime: '08:30', endTime: '10:00', location: 'H1', capacity: 10, assignedStudentsCount: 0 },
      { _id: oid(), componentType: 'lecture', groupNumber: 'L2', day: 'Sunday', startTime: '10:15', endTime: '11:45', location: 'H2', capacity: 10, assignedStudentsCount: 0 },
      { _id: oid(), componentType: 'tutorial', groupNumber: 'T1', day: 'Monday', startTime: '12:00', endTime: '13:30', location: 'C1', capacity: 10, assignedStudentsCount: 0 },
    ],
  });
  const off501 = await CourseOffering.create({
    course: c501._id,
    term: activeTerm._id,
    academicYear: activeTerm.academicYear,
    published: true,
    slots: [
      { _id: oid(), componentType: 'lecture', groupNumber: 'L1', day: 'Sunday', startTime: '10:15', endTime: '11:45', location: 'H3', capacity: 10, assignedStudentsCount: 0 },
      { _id: oid(), componentType: 'lecture', groupNumber: 'L2', day: 'Tuesday', startTime: '12:00', endTime: '13:30', location: 'H4', capacity: 10, assignedStudentsCount: 0 },
      { _id: oid(), componentType: 'lab', groupNumber: 'Lab1', day: 'Wednesday', startTime: '10:15', endTime: '11:45', location: 'C2', capacity: 1, assignedStudentsCount: 0 },
    ],
  });
  const off502 = await CourseOffering.create({
    course: c502._id,
    term: activeTerm._id,
    academicYear: activeTerm.academicYear,
    published: true,
    slots: [
      { _id: oid(), componentType: 'lecture', groupNumber: 'L1', day: 'Thursday', startTime: '12:00', endTime: '13:30', location: 'H5', capacity: 10, assignedStudentsCount: 0 },
    ],
  });

  const [advisor, coord, admin, student, otherStudent, inactiveAdvisor] = await User.insertMany([
    { _id: oid(), fullName: 'Auto Adv', email: 'adv.auto@guc.edu.eg', role: 'advisor', accountStatus: 'active', advisingStatus: 'active', passwordHash: 'x' },
    { _id: oid(), fullName: 'Auto Coord', email: 'coord.auto@guc.edu.eg', role: 'coordinator', accountStatus: 'active', passwordHash: 'x' },
    { _id: oid(), fullName: 'Auto Admin', email: 'admin.auto@guc.edu.eg', role: 'administrator', accountStatus: 'active', passwordHash: 'x' },
    { _id: oid(), fullName: 'Auto Student', email: 'stud.auto@student.guc.edu.eg', role: 'advising-student', accountStatus: 'active', passwordHash: 'x' },
    { _id: oid(), fullName: 'Race Student', email: 'race.auto@student.guc.edu.eg', role: 'advising-student', accountStatus: 'active', passwordHash: 'x' },
    { _id: oid(), fullName: 'Inactive Adv', email: 'inact.auto@guc.edu.eg', role: 'advisor', accountStatus: 'inactive', passwordHash: 'x' },
  ]);

  const [profile, raceProfile] = await StudentProfile.insertMany([
    { user: student._id, studentId: '55-93001', studentType: 'Advising Student', major: 'CS', faculty: 'MET', currentSemester: 5, gpa: 2.1, academicStanding: 'Good Standing', advisor: advisor._id },
    { user: otherStudent._id, studentId: '55-93002', studentType: 'Advising Student', major: 'CS', faculty: 'MET', currentSemester: 5, gpa: 2.2, academicStanding: 'Good Standing', advisor: advisor._id },
  ]);

  // Student passed CSEN 102; failed CSEN 301 (mandatory); CSEN 501 selected on draft; CSEN 502 eligible suggestion
  await Enrollment.create({ student: student._id, course: c102._id, term: pastTerm._id, groupNumber: 1, status: 'completed', grade: 'A' });
  await Enrollment.create({ student: otherStudent._id, course: c102._id, term: pastTerm._id, groupNumber: 1, status: 'completed', grade: 'A' });
  await CourseRecord.create({ student: profile._id, course: c301._id, term: pastTerm._id, attemptType: 'regular', gradePercentage: 40, mandatoryReasons: ['failed'] });

  await StudentSchedulingPreference.create({
    student: student._id,
    status: 'submitted',
    desiredDaysOff: [{ label: 'Saturday', priority: 1 }],
    preferredSlots: [{ dayOfWeek: 'Sunday', startTime: '08:30', endTime: '10:00', isAvailable: false, priority: 2 }],
  });

  await Schedule.create({
    student: profile._id,
    term: activeTerm._id,
    status: 'draft',
    mandatoryCourses: [c301._id],
    entries: [
      { courseOffering: off301._id, isMandatory: true, assignedSlots: [] },
      { courseOffering: off501._id, isMandatory: false, assignedSlots: [] },
    ],
  });
  await Schedule.create({
    student: raceProfile._id,
    term: activeTerm._id,
    status: 'draft',
    mandatoryCourses: [],
    entries: [{ courseOffering: off501._id, isMandatory: false, assignedSlots: [] }],
  });

  db.advisor = advisor;
  db.coord = coord;
  db.admin = admin;
  db.student = student;
  db.otherStudent = otherStudent;
  db.inactiveAdvisor = inactiveAdvisor;
  db.off301 = off301;
  db.off501 = off501;
  db.off502 = off502;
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

test('POST /api/auto-builder/:studentId/propose returns preview without reserving seats and respects preferences', async () => {
  const staff = asUser({ _id: String(db.advisor._id), role: 'advisor', accountStatus: 'active', advisingStatus: 'active' });
  const res = await staff(request(app).post(`/api/auto-builder/${db.student._id}/propose`)).send({});
  assert.equal(res.status, 200);
  const data = res.body.data;
  assert.equal(data.complete, true);
  assert.ok(data.proposalId);
  assert.ok(data.calendarPreview.week.length === 6);
  // Preferred Saturday off => must avoid Saturday L1 and pick Sunday L2 for CSEN 301!
  const allSlots = data.assignments.flatMap((a) => a.slots);
  assert.equal(allSlots.some((s) => s.day === 'Saturday'), false);
  assert.ok(data.preferenceResults.some((p) => p.label.includes('Saturday') && p.status === 'satisfied'));

  // Proposing must NOT increment DB assignedStudentsCount
  const freshOff = await CourseOffering.findById(db.off301._id).lean();
  assert.ok(freshOff.slots.every((s) => s.assignedStudentsCount === 0));
});

test('POST /api/auto-builder/:studentId/move-slot allows clash-free edits, rejects clashes, and recalculates matchScore', async () => {
  const staff = asUser({ _id: String(db.advisor._id), role: 'advisor', accountStatus: 'active', advisingStatus: 'active' });
  const propRes = await staff(request(app).post(`/api/auto-builder/${db.student._id}/propose`)).send({});
  assert.equal(propRes.status, 200);
  const prop = propRes.body.data;
  const initialScore = prop.matchScore;

  // Attempt to move CSEN 501 lecture to Sunday 10:15-11:45 (clashes with CSEN 301 lecture L2) -> 409
  const sun501 = db.off501.slots.find((s) => s.groupNumber === 'L1');
  const clashRes = await staff(request(app).post(`/api/auto-builder/${db.student._id}/move-slot`)).send({
    proposalId: prop.proposalId,
    offeringId: String(db.off501._id),
    componentType: 'lecture',
    targetSlotId: String(sun501._id),
  });
  assert.equal(clashRes.status, 409);
  assert.match(clashRes.body.message, /clashes with CSEN 301/i);

  // Move CSEN 301 lecture from Sunday L2 to Saturday L1 (no clash, but breaks Saturday-off preference -> lower matchScore)
  const sat301 = db.off301.slots.find((s) => s.groupNumber === 'L1');
  const movedRes = await staff(request(app).post(`/api/auto-builder/${db.student._id}/move-slot`)).send({
    proposalId: prop.proposalId,
    offeringId: String(db.off301._id),
    componentType: 'lecture',
    targetSlotId: String(sat301._id),
  });
  assert.equal(movedRes.status, 200);
  assert.ok(movedRes.body.data.matchScore < initialScore);
  assert.ok(movedRes.body.data.preferenceResults.some((p) => p.label.includes('Saturday') && p.status === 'not_satisfied'));
});

test('POST /api/auto-builder/:studentId/propose supports includeSuggestedCourses within credit allowance', async () => {
  const coord = asUser({ _id: String(db.coord._id), role: 'coordinator', accountStatus: 'active' });
  const res = await coord(request(app).post(`/api/auto-builder/${db.student._id}/propose`)).send({
    includeSuggestedCourses: true,
  });
  assert.equal(res.status, 200);
  assert.ok(res.body.data.assignments.some((a) => a.code === 'CSEN 502' && a.suggested));
});

test('Accept atomically saves draft, passes validateSchedule with 0 blocking issues, and prevents double-booking', async () => {
  const staff = asUser({ _id: String(db.advisor._id), role: 'advisor', accountStatus: 'active', advisingStatus: 'active' });
  const propRes = await staff(request(app).post(`/api/auto-builder/${db.student._id}/propose`)).send({});
  assert.equal(propRes.status, 200);
  const { proposalId } = propRes.body.data;

  const acceptRes = await staff(request(app).post(`/api/auto-builder/${db.student._id}/accept`)).send({ proposalId });
  assert.equal(acceptRes.status, 200);
  assert.equal(acceptRes.body.data.validation.blockingCount, 0);
  assert.equal(acceptRes.body.data.validation.valid, true);

  // Double-accept must return 409 and NOT increment capacities again
  const secondAccept = await staff(request(app).post(`/api/auto-builder/${db.student._id}/accept`)).send({ proposalId });
  assert.equal(secondAccept.status, 409);

  const labSlot = (await CourseOffering.findById(db.off501._id).lean()).slots.find((s) => s.componentType === 'lab');
  assert.equal(labSlot.assignedStudentsCount, 1);
});

test('Concurrent seat exhaustion between propose and accept rolls back and reports the full slot', async () => {
  const staff = asUser({ _id: String(db.advisor._id), role: 'advisor', accountStatus: 'active', advisingStatus: 'active' });
  // Ensure lab capacity=1 already taken by test above; now artificially re-propose by resetting assignedStudentsCount=0,
  // generating proposal for raceProfile, then exhausting the lab seat right before accept!
  await CourseOffering.updateOne(
    { _id: db.off501._id, 'slots.componentType': 'lab' },
    { $set: { 'slots.$.assignedStudentsCount': 0 } },
  );

  const propRes = await staff(request(app).post(`/api/auto-builder/${db.otherStudent._id}/propose`)).send({});
  assert.equal(propRes.status, 200);
  const { proposalId } = propRes.body.data;

  const off501Before = await CourseOffering.findById(db.off501._id).lean();
  const l1Before = off501Before.slots.find((s) => s.groupNumber === 'L1').assignedStudentsCount;
  const l2Before = off501Before.slots.find((s) => s.groupNumber === 'L2').assignedStudentsCount;

  // Another advisor takes the last seat on Lab1 before accept
  await CourseOffering.updateOne(
    { _id: db.off501._id, 'slots.componentType': 'lab' },
    { $set: { 'slots.$.assignedStudentsCount': 1 } },
  );

  const acceptRes = await staff(request(app).post(`/api/auto-builder/${db.otherStudent._id}/accept`)).send({ proposalId });
  assert.equal(acceptRes.status, 409);
  assert.match(acceptRes.body.message, /CSEN 501 lab/i);

  // Earlier lecture slot reserved in the same batch must have rolled back to its prior count!
  const off501After = await CourseOffering.findById(db.off501._id).lean();
  const l1 = off501After.slots.find((s) => s.groupNumber === 'L1');
  const l2 = off501After.slots.find((s) => s.groupNumber === 'L2');
  assert.equal(l1.assignedStudentsCount, l1Before);
  assert.equal(l2.assignedStudentsCount, l2Before);
});

test('Role & authentication checks reject students, administrators, inactive users, and unauthenticated callers', async () => {
  const url = `/api/auto-builder/${db.student._id}/propose`;
  assert.equal((await request(app).post(url).send({})).status, 401);

  for (const [role, id] of [
    ['advising-student', db.student._id],
    ['normal-student', db.otherStudent._id],
    ['administrator', db.admin._id],
  ]) {
    const res = await asUser({ _id: String(id), role, accountStatus: 'active' })(request(app).post(url).send({}));
    assert.equal(res.status, 403, role);
  }

  const inactive = await asUser({ _id: String(db.inactiveAdvisor._id), role: 'advisor', accountStatus: 'inactive' })(
    request(app).post(url).send({}),
  );
  assert.equal(inactive.status, 403);
});
