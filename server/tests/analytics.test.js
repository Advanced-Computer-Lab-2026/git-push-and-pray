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
import SlotChangeRequest from '../src/models/SlotChangeRequest.js';
import StudentProfile from '../src/models/StudentProfile.js';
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
  const emptyTerm = await AcademicTerm.create({ academicYear: '2028/2029', season: 'Summer', status: 'Upcoming' });

  const c102 = await Course.create({
    code: 'CSEN 102', codeKey: 'csen 102', name: 'Intro to CS', creditHours: 4,
    courseType: 'core', major: 'CSEN', recommendedSemester: 1, offeringSeason: 'Both',
    lectureHours: 2, tutorialHours: 2,
  });
  const c301 = await Course.create({
    code: 'CSEN 301', codeKey: 'csen 301', name: 'Data Structures', creditHours: 4,
    courseType: 'core', major: 'CSEN', recommendedSemester: 3, offeringSeason: 'Both',
    prerequisites: ['CSEN 102'], lectureHours: 2, tutorialHours: 2, labHours: 2,
  });
  const c401 = await Course.create({
    code: 'CSEN 401', codeKey: 'csen 401', name: 'Computer Architecture', creditHours: 4,
    courseType: 'core', major: 'CSEN', recommendedSemester: 4, offeringSeason: 'Spring',
    prerequisites: ['CSEN 301'], lectureHours: 2, tutorialHours: 2,
  });

  await CourseOffering.create({
    course: c301._id,
    term: activeTerm._id,
    academicYear: activeTerm.academicYear,
    published: true,
    slots: [
      { componentType: 'lecture', groupNumber: 'L1', day: 'Saturday', startTime: '08:30', endTime: '10:00', location: 'H1', capacity: 10, assignedStudentsCount: 10 }, // 100% Full
      { componentType: 'tutorial', groupNumber: 'T1', day: 'Saturday', startTime: '10:15', endTime: '11:45', location: 'C7.201', capacity: 10, assignedStudentsCount: 9 }, // 90% Almost full
      { componentType: 'tutorial', groupNumber: 'T2', day: 'Monday', startTime: '12:00', endTime: '13:30', location: 'B9.901', capacity: 10, assignedStudentsCount: 2 }, // 20% Underused
    ],
  });

  // 1-seat offering for CSEN 401 while 2 students are eligible -> shortage of 1
  await CourseOffering.create({
    course: c401._id,
    term: activeTerm._id,
    academicYear: activeTerm.academicYear,
    published: true,
    slots: [
      { componentType: 'lecture', groupNumber: 'L1', day: 'Tuesday', startTime: '08:30', endTime: '10:00', location: 'H1', capacity: 1, assignedStudentsCount: 1 },
      { componentType: 'tutorial', groupNumber: 'T1', day: 'Tuesday', startTime: '10:15', endTime: '11:45', location: 'C7.201', capacity: 1, assignedStudentsCount: 1 },
    ],
  });

  // Coordinator, Admin, Advisor, Advising Students
  const coord = await User.create({ fullName: 'Coord User', email: 'coord.an@guc.edu.eg', role: 'coordinator', passwordHash: 'x' });
  const admin = await User.create({ fullName: 'Admin User', email: 'admin.an@guc.edu.eg', role: 'administrator', passwordHash: 'x' });
  const advisor = await User.create({ fullName: 'Adv User', email: 'adv.an@guc.edu.eg', role: 'advisor', passwordHash: 'x' });

  // Student 1: completed CSEN 102, failed CSEN 301 (forced demand on CSEN 301)
  const s1User = await User.create({ fullName: 'Stu One', email: 'stu1.an@student.guc.edu.eg', role: 'advising-student', passwordHash: 'x' });
  const s1Prof = await StudentProfile.create({ user: s1User._id, studentId: '55-70001', studentType: 'advising', major: 'CSEN', currentSemester: 4, gpa: 2.8 });
  await Enrollment.create({ student: s1User._id, course: c102._id, term: pastTerm._id, groupNumber: 1, status: 'completed', grade: 'B' });
  await CourseRecord.create({ student: s1Prof._id, course: c301._id, term: pastTerm._id, attemptType: 'regular', gradePercentage: 35, mandatoryReasons: ['failed'] });

  // Student 2 & 3: completed CSEN 102 + CSEN 301 -> both eligible on standard path for CSEN 401! (2 > 1 seat => shortage)
  const s2User = await User.create({ fullName: 'Stu Two', email: 'stu2.an@student.guc.edu.eg', role: 'advising-student', passwordHash: 'x' });
  const s2Prof = await StudentProfile.create({ user: s2User._id, studentId: '55-70002', studentType: 'advising', major: 'CSEN', currentSemester: 4, gpa: 2.1 });
  await Enrollment.create({ student: s2User._id, course: c102._id, term: pastTerm._id, groupNumber: 1, status: 'completed', grade: 'A' });
  await Enrollment.create({ student: s2User._id, course: c301._id, term: pastTerm._id, groupNumber: 1, status: 'completed', grade: 'B+' });

  const s3User = await User.create({ fullName: 'Stu Three', email: 'stu3.an@student.guc.edu.eg', role: 'advising-student', passwordHash: 'x' });
  await StudentProfile.create({ user: s3User._id, studentId: '55-70003', studentType: 'advising', major: 'CSEN', currentSemester: 5, gpa: 1.9 });
  await Enrollment.create({ student: s3User._id, course: c102._id, term: pastTerm._id, groupNumber: 1, status: 'completed', grade: 'A-' });
  await Enrollment.create({ student: s3User._id, course: c301._id, term: pastTerm._id, groupNumber: 1, status: 'completed', grade: 'B' });

  // Slot-change hotspots: 2 requests moving out of CSEN 301 T1 to T2
  await SlotChangeRequest.create([
    {
      student: s1User._id,
      studentProfile: s1Prof._id,
      schedule: oid(),
      term: activeTerm._id,
      courseCode: 'CSEN 301',
      courseName: 'Data Structures',
      componentType: 'tutorial',
      currentSlot: { type: 'tutorial', groupNumber: 'T1', day: 'Saturday', startTime: '10:15', endTime: '11:45', room: 'C7.201' },
      preferenceNote: 'Please move me to T2',
      status: 'Pending',
    },
    {
      student: s2User._id,
      studentProfile: s2Prof._id,
      schedule: oid(),
      term: activeTerm._id,
      courseCode: 'CSEN 301',
      courseName: 'Data Structures',
      componentType: 'tutorial',
      currentSlot: { type: 'tutorial', groupNumber: 'T1', day: 'Saturday', startTime: '10:15', endTime: '11:45', room: 'C7.201' },
      status: 'Approved',
      response: { approvedSlot: { type: 'tutorial', groupNumber: 'T2', day: 'Monday', startTime: '12:00', endTime: '13:30', room: 'B9.901' } },
    },
  ]);

  db.coord = { id: String(coord._id), role: 'coordinator' };
  db.admin = { id: String(admin._id), role: 'administrator' };
  db.advisor = { id: String(advisor._id), role: 'advisor' };
  db.student = { id: String(s1User._id), role: 'advising-student' };
  db.activeTermId = String(activeTerm._id);
  db.emptyTermId = String(emptyTerm._id);
});

after(async () => {
  await mongoose.disconnect();
});

test('role authorization allows coordinator & administrator only and rejects advisor & student', async () => {
  for (const actor of [db.advisor, db.student]) {
    const res = await asUser(actor)(request(app).get(`/api/analytics/summary?termId=${db.activeTermId}`));
    assert.equal(res.status, 403);
  }
  const adminRes = await asUser(db.admin)(request(app).get(`/api/analytics/summary?termId=${db.activeTermId}`));
  assert.equal(adminRes.status, 200);
});

test('summary cards match hand calculations on seeded offerings', async () => {
  const res = await asUser(db.coord)(request(app).get(`/api/analytics/summary?termId=${db.activeTermId}`));
  assert.equal(res.status, 200);
  const s = res.body.data;
  // Total published seats: 10 + 10 + 10 + 1 + 1 = 32; assigned: 10 + 9 + 2 + 1 + 1 = 23
  assert.equal(s.totalPublishedSeats, 32);
  assert.equal(s.totalAssignedSeats, 23);
  assert.equal(s.totalGroups, 5);
  assert.equal(s.fullGroupsCount, 3); // CSEN 301 L1, CSEN 401 L1, CSEN 401 T1
  assert.equal(s.almostFullGroupsCount, 1); // CSEN 301 T1 (90%)
  assert.equal(s.underusedGroupsCount, 1); // CSEN 301 T2 (20%)
  assert.equal(s.shortageCoursesCount, 2); // CSEN 401 (demand 2 > 1 seat) & CSEN 301 (missing lab for 1 forced student)
  assert.equal(s.hotspotsCount, 2);
});

test('utilization heatmap filters cleanly by building and room', async () => {
  const resAll = await asUser(db.coord)(request(app).get(`/api/analytics/utilization?termId=${db.activeTermId}`));
  assert.equal(resAll.status, 200);
  assert.equal(resAll.body.data.totalRoomsCount, 3); // H1, C7.201, B9.901
  const satSlot1 = resAll.body.data.cells.find((c) => c.day === 'Saturday' && c.startTime === '08:30');
  assert.equal(satSlot1.roomsInUseCount, 1);

  const resC7 = await asUser(db.coord)(request(app).get(`/api/analytics/utilization?termId=${db.activeTermId}&building=C7`));
  assert.equal(resC7.status, 200);
  assert.equal(resC7.body.data.totalRoomsCount, 1);
  assert.deepEqual(resC7.body.data.rooms, ['C7.201']);
});

test('fill-rates returns Full, Almost full, and Underused badges and status filtering works', async () => {
  const res = await asUser(db.coord)(request(app).get(`/api/analytics/fill-rates?termId=${db.activeTermId}&status=almost_full`));
  assert.equal(res.status, 200);
  assert.equal(res.body.data.groups.length, 1);
  assert.equal(res.body.data.groups[0].groupNumber, 'T1');
  assert.equal(res.body.data.groups[0].statusLabel, 'Almost full');
});

test('demand-supply identifies CSEN 401 standard-path shortage and CSEN 301 lab missing offering', async () => {
  const res = await asUser(db.coord)(request(app).get(`/api/analytics/demand-supply?termId=${db.activeTermId}`));
  assert.equal(res.status, 200);
  const c401 = res.body.data.courses.find((c) => c.courseCode === 'CSEN 401');
  assert.ok(c401);
  assert.equal(c401.totalDemand, 2);
  assert.equal(c401.standardDemand, 2);
  assert.equal(c401.hasShortage, true);
  assert.equal(c401.maxShortage, 1);

  const c301 = res.body.data.courses.find((c) => c.courseCode === 'CSEN 301');
  assert.ok(c301);
  assert.equal(c301.forcedDemand, 1);
});

test('hotspots and recommendations return supporting counts, CSV exports work, and empty terms return empty state', async () => {
  const hotspotsRes = await asUser(db.coord)(request(app).get(`/api/analytics/hotspots?termId=${db.activeTermId}`));
  assert.equal(hotspotsRes.status, 200);
  assert.equal(hotspotsRes.body.data.mostRequestedFrom[0].requestCount, 2);
  assert.ok(hotspotsRes.body.data.mostRequestedReplacements.some((r) => r.groupNumber === 'T2'));

  const recsRes = await asUser(db.coord)(request(app).get(`/api/analytics/recommendations?termId=${db.activeTermId}`));
  assert.equal(recsRes.status, 200);
  const recs = recsRes.body.data.recommendations;
  assert.ok(recs.some((r) => r.category === 'shortage' && r.courseCode === 'CSEN 401'));
  assert.ok(recs.some((r) => r.category === 'rebalance' && r.courseCode === 'CSEN 301'));
  assert.ok(recs.some((r) => r.category === 'hotspot' && r.detail.includes('2')));

  const csvRes = await asUser(db.coord)(request(app).get(`/api/analytics/export?termId=${db.activeTermId}&view=demand-supply`));
  assert.equal(csvRes.status, 200);
  assert.match(csvRes.headers['content-type'], /text\/csv/);
  assert.ok(csvRes.text.includes('CSEN 401'));

  const emptyRes = await asUser(db.coord)(request(app).get(`/api/analytics/summary?termId=${db.emptyTermId}`));
  assert.equal(emptyRes.status, 200);
  assert.equal(emptyRes.body.data.empty, true);
  assert.equal(emptyRes.body.data.totalPublishedSeats, 0);
});
