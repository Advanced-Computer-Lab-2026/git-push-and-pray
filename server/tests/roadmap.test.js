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
import StudentProfile from '../src/models/StudentProfile.js';
import User from '../src/models/User.js';
import CourseRecord from '../src/models/view_advisor_failed_unattended_courses_course_record_model.js';
import {
  buildCourseGraphFromCourses,
  computeCourseStatusesFromData,
  computeCriticalPath,
  computeStudentProgressFromData,
} from '../src/services/academicProgress/index.js';
import { isEligibleCourse } from '../src/services/mandatoryCourseSelectionService.js';
import { buildRoadmapPayload } from '../src/services/roadmapService.js';

const oid = () => new mongoose.Types.ObjectId();
const asUser = (payload) => (req) =>
  req.set('Authorization', `Bearer ${createMockToken(payload)}`);

const db = {};

before(async () => {
  assert.ok(env.mongoDbName.startsWith('guc_test_'), 'refusing to run outside a guc_test_ database');
  if (env.mongoDnsServers.length > 0) dns.setServers(env.mongoDnsServers);
  await mongoose.connect(env.mongoUri, { dbName: env.mongoDbName, serverSelectionTimeoutMS: 15000 });
  await mongoose.connection.dropDatabase();

  const pastTerm1 = await AcademicTerm.create({ academicYear: '2025/2026', season: 'Winter', status: 'Completed' });
  const pastTerm2 = await AcademicTerm.create({ academicYear: '2025/2026', season: 'Spring', status: 'Completed' });
  const activeTerm = await AcademicTerm.create({ academicYear: '2026/2027', season: 'Spring', status: 'Active' });

  const c102 = await Course.create({
    code: 'CSEN 102', codeKey: 'csen 102', name: 'Intro to CS', creditHours: 6, courseType: 'core',
    faculty: 'MET', major: 'All', recommendedSemester: 1, offeringSeasons: ['Winter', 'Spring'], prerequisites: [],
  });
  const c202 = await Course.create({
    code: 'CSEN 202', codeKey: 'csen 202', name: 'Intro to Programming', creditHours: 6, courseType: 'core',
    faculty: 'MET', major: 'All', recommendedSemester: 2, offeringSeasons: ['Winter', 'Spring'], prerequisites: ['CSEN 102'],
  });
  const c301 = await Course.create({
    code: 'CSEN 301', codeKey: 'csen 301', name: 'Data Structures', creditHours: 6, courseType: 'core',
    faculty: 'CS', major: 'CS', recommendedSemester: 3, offeringSeasons: ['Winter', 'Spring'], prerequisites: ['CSEN 102', 'CSEN 202'],
  });
  const c602 = await Course.create({
    code: 'CSEN 602', codeKey: 'csen 602', name: 'Operating Systems', creditHours: 4, courseType: 'core',
    faculty: 'CS', major: 'CS', recommendedSemester: 6, offeringSeasons: ['Spring'], prerequisites: ['CSEN 301'],
  });
  const c701 = await Course.create({
    code: 'CSEN 701', codeKey: 'csen 701', name: 'Algorithms & Architecture', creditHours: 4, courseType: 'core',
    faculty: 'CS', major: 'CS', recommendedSemester: 7, offeringSeasons: ['Winter'], prerequisites: ['CSEN 102', 'CSEN 202', 'CSEN 301'],
  });
  const cElec = await Course.create({
    code: 'CSEN 1061', codeKey: 'csen 1061', name: 'Machine Learning', creditHours: 4, courseType: 'elective',
    faculty: 'CS', major: 'CS', recommendedSemester: null, offeringSeasons: ['Winter', 'Spring'], prerequisites: [],
  });
  const cDmet = await Course.create({
    code: 'DMET 502', codeKey: 'dmet 502', name: 'Computer Graphics', creditHours: 6, courseType: 'core',
    faculty: 'DMET', major: 'DMET', recommendedSemester: 5, offeringSeasons: ['Winter'], prerequisites: ['CSEN 202'],
  });

  const [advisorUser, coordUser, normUser, adminUser, studentBlocked, studentHealthy, studentDone, inactiveStudent] =
    await User.insertMany([
      { _id: oid(), fullName: 'Advisor One', email: 'adv.road@guc.edu.eg', role: 'advisor', accountStatus: 'active', advisingStatus: 'active', passwordHash: 'x' },
      { _id: oid(), fullName: 'Coord One', email: 'coord.road@guc.edu.eg', role: 'coordinator', accountStatus: 'active', passwordHash: 'x' },
      { _id: oid(), fullName: 'Normal One', email: 'norm.road@student.guc.edu.eg', role: 'normal-student', accountStatus: 'active', passwordHash: 'x' },
      { _id: oid(), fullName: 'Admin One', email: 'admin.road@guc.edu.eg', role: 'administrator', accountStatus: 'active', passwordHash: 'x' },
      { _id: oid(), fullName: 'Blocked Student', email: 'blocked.road@student.guc.edu.eg', role: 'advising-student', accountStatus: 'active', passwordHash: 'x' },
      { _id: oid(), fullName: 'Healthy Student', email: 'healthy.road@student.guc.edu.eg', role: 'advising-student', accountStatus: 'active', passwordHash: 'x' },
      { _id: oid(), fullName: 'Graduate Ready', email: 'done.road@student.guc.edu.eg', role: 'advising-student', accountStatus: 'active', passwordHash: 'x' },
      { _id: oid(), fullName: 'Inactive Student', email: 'inactive.road@student.guc.edu.eg', role: 'advising-student', accountStatus: 'inactive', passwordHash: 'x' },
    ]);

  const [profBlocked, profHealthy, profDone] = await StudentProfile.insertMany([
    { user: studentBlocked._id, studentId: '55-91001', studentType: 'Advising Student', major: 'CS', faculty: 'MET', currentSemester: 6, gpa: 3.1, academicStanding: 'Good Standing', advisor: advisorUser._id },
    { user: studentHealthy._id, studentId: '58-91002', studentType: 'Advising Student', major: 'CS', faculty: 'MET', currentSemester: 5, gpa: 1.9, academicStanding: 'Good Standing', advisor: advisorUser._id },
    { user: studentDone._id, studentId: '52-91003', studentType: 'Advising Student', major: 'CS', faculty: 'MET', currentSemester: 10, gpa: 1.4, academicStanding: 'Good Standing', advisor: advisorUser._id },
    { user: normUser._id, studentId: '58-91004', studentType: 'Normal Student', major: 'CS', faculty: 'MET', currentSemester: 5, gpa: 2.0, academicStanding: 'Good Standing' },
  ]);

  // 1) studentBlocked: passed 102 & 202, failed CSEN 301 (blocks 602 & 701!)
  await Enrollment.insertMany([
    { student: studentBlocked._id, course: c102._id, term: pastTerm1._id, groupNumber: 1, status: 'completed', grade: 'B+' },
    { student: studentBlocked._id, course: c202._id, term: pastTerm2._id, groupNumber: 1, status: 'completed', grade: 'B' },
    { student: studentBlocked._id, course: c301._id, term: pastTerm2._id, groupNumber: 1, status: 'completed', grade: 'F' },
  ]);
  await CourseRecord.create({
    student: profBlocked._id, course: c301._id, term: pastTerm2._id, attemptType: 'regular', gradePercentage: 38, mandatoryReasons: ['failed'],
  });

  // 2) studentHealthy: passed 102, 202, 301; registered in 602 this Spring; 701 waits for Winter
  await Enrollment.insertMany([
    { student: studentHealthy._id, course: c102._id, term: pastTerm1._id, groupNumber: 1, status: 'completed', grade: 'A' },
    { student: studentHealthy._id, course: c202._id, term: pastTerm1._id, groupNumber: 1, status: 'completed', grade: 'A-' },
    { student: studentHealthy._id, course: c301._id, term: pastTerm2._id, groupNumber: 1, status: 'completed', grade: 'B+' },
    { student: studentHealthy._id, course: c602._id, term: activeTerm._id, groupNumber: 1, status: 'registered', grade: '' },
  ]);

  // 3) studentDone: completed every CS curriculum course including elective
  await Enrollment.insertMany([
    { student: studentDone._id, course: c102._id, term: pastTerm1._id, groupNumber: 1, status: 'completed', grade: 'A+' },
    { student: studentDone._id, course: c202._id, term: pastTerm1._id, groupNumber: 1, status: 'completed', grade: 'A' },
    { student: studentDone._id, course: c301._id, term: pastTerm2._id, groupNumber: 1, status: 'completed', grade: 'A-' },
    { student: studentDone._id, course: c602._id, term: pastTerm2._id, groupNumber: 1, status: 'completed', grade: 'B+' },
    { student: studentDone._id, course: c701._id, term: pastTerm1._id, groupNumber: 1, status: 'completed', grade: 'A' },
    { student: studentDone._id, course: cElec._id, term: pastTerm2._id, groupNumber: 1, status: 'completed', grade: 'A' },
  ]);

  db.activeTerm = activeTerm;
  db.csCourses = [c102, c202, c301, c602, c701, cElec];
  db.cDmet = cDmet;
  db.advisorUser = advisorUser;
  db.coordUser = coordUser;
  db.normUser = normUser;
  db.adminUser = adminUser;
  db.studentBlocked = studentBlocked;
  db.studentHealthy = studentHealthy;
  db.studentDone = studentDone;
  db.inactiveStudent = inactiveStudent;
  db.profBlocked = profBlocked;
  db.profHealthy = profHealthy;
  db.profDone = profDone;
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

test('buildRoadmapPayload handles xxxx electives, 3 prerequisites, warnings, and 100% completion', () => {
  const courses = [
    { _id: '1', code: 'CSEN 102', name: 'Intro', creditHours: 6, courseType: 'core', major: 'All', recommendedSemester: 1, offeringSeasons: ['Winter', 'Spring'], prerequisites: [] },
    { _id: '2', code: 'CSEN 202', name: 'Prog', creditHours: 6, courseType: 'core', major: 'All', recommendedSemester: 2, offeringSeasons: ['Winter', 'Spring'], prerequisites: ['CSEN 102'] },
    { _id: '3', code: 'CSEN 301', name: 'Data Structures', creditHours: 6, courseType: 'core', major: 'CS', recommendedSemester: 3, offeringSeasons: ['Winter', 'Spring'], prerequisites: ['CSEN 102', 'CSEN 202'] },
    { _id: '4', code: 'CSEN 701', name: 'Systems', creditHours: 4, courseType: 'core', major: 'CS', recommendedSemester: 7, offeringSeasons: ['Winter'], prerequisites: ['CSEN 102', 'CSEN 202', 'CSEN 301'] },
    { _id: '5', code: 'CSEN xxxx', name: 'Technical Elective', creditHours: 4, courseType: 'elective', major: 'CS', recommendedSemester: null, offeringSeasons: ['Winter', 'Spring'], prerequisites: ['MISSING 999'] },
  ];
  const profile = { _id: 'p1', user: 'u1', studentId: '55-11111', major: 'CS', faculty: 'MET', currentSemester: 5, gpa: 1.5, academicStanding: 'Good Standing' };
  const term = { _id: 't1', season: 'Spring', academicYear: '2026/2027' };
  const results = courses.map((c) => ({ course: c, passed: true, grade: 'A', term: 'Winter 2025/2026', season: 'Winter', academicYear: '2025/2026' }));
  const graph = buildCourseGraphFromCourses(courses, 'CS');
  const progress = computeStudentProgressFromData({ profile, user: { _id: 'u1', fullName: 'Done' }, results, majorCourses: courses });
  const statuses = computeCourseStatusesFromData({ graph, progress, profile, term });
  const cp = computeCriticalPath({ graph, remainingCodes: progress.remainingCourses.map((c) => c.code), startTerm: term });

  const payload = buildRoadmapPayload({ progress, graph, statuses, criticalPathResult: cp });
  assert.equal(payload.student.percentProgress, 100);
  assert.equal(payload.student.degreeCompleted, true);
  assert.equal(payload.earliestGraduationTerm, null);
  assert.equal(payload.electiveSlots.length, 1);
  assert.equal(payload.electiveSlots[0].code, 'Elective slot');
  assert.ok(payload.dataWarnings.some((w) => w.type === 'missing_prerequisite'));
  assert.equal(payload.nodes.find((n) => n.code === 'CSEN 701').prerequisites.length, 3);
});

test('GET /api/roadmap/me returns own roadmap, failed chain locks, and matches isEligibleCourse', async () => {
  const res = await asUser({ _id: String(db.studentBlocked._id), role: 'advising-student', accountStatus: 'active' })(
    request(app).get('/api/roadmap/me'),
  );
  assert.equal(res.status, 200);
  const data = res.body.data;
  assert.equal(data.student.studentId, '55-91001');
  assert.equal(data.student.completedHours, 12);
  assert.equal(data.nodes.some((n) => n.code === 'DMET 502'), false);

  const dsNode = data.nodes.find((n) => n.code === 'CSEN 301');
  const osNode = data.nodes.find((n) => n.code === 'CSEN 602');
  const algNode = data.nodes.find((n) => n.code === 'CSEN 701');
  assert.equal(dsNode.status, 'failed');
  assert.ok(dsNode.unlocks.includes('CSEN 602'));
  assert.ok(dsNode.unlocks.includes('CSEN 701'));
  assert.equal(osNode.status, 'locked');
  assert.deepEqual(osNode.missingPrereqs, ['CSEN 301']);
  assert.equal(algNode.status, 'locked');
  assert.deepEqual(algNode.missingPrereqs, ['CSEN 301']);
  assert.deepEqual(data.criticalPath.chain, ['CSEN 301', 'CSEN 602']);
  assert.equal(data.criticalPath.minTermsRequired, 4);

  // Every locked node must list at least one missing prerequisite
  for (const node of data.nodes.filter((n) => n.status === 'locked')) {
    assert.ok(node.missingPrereqs.length >= 1, `${node.code} is locked without missingPrereqs`);
  }
});

test('Statuses match isEligibleCourse across 3 advising students at different progress levels', async () => {
  const cases = [
    { user: db.studentBlocked, passed: [db.csCourses[0], db.csCourses[1]] },
    { user: db.studentHealthy, passed: [db.csCourses[0], db.csCourses[1], db.csCourses[2]] },
    { user: db.studentDone, passed: db.csCourses },
  ];

  for (const { user, passed } of cases) {
    const res = await asUser({ _id: String(db.advisorUser._id), role: 'advisor', accountStatus: 'active', advisingStatus: 'active' })(
      request(app).get(`/api/roadmap/${user._id}`),
    );
    assert.equal(res.status, 200);
    const data = res.body.data;
    const passedSet = new Set(passed.flatMap((c) => [String(c._id), c.code.toLowerCase()]));
    const profileObj = { major: 'CS', currentSemester: data.student.currentSemester };

    for (const node of data.nodes) {
      if (node.status === 'in_progress') continue;
      const courseDoc = db.csCourses.find((c) => c.code === node.code);
      assert.equal(
        node.eligibleThisSemester,
        isEligibleCourse(courseDoc, profileObj, db.activeTerm, passedSet),
        `Eligibility mismatch for ${node.code} on ${data.student.studentId}`,
      );
    }
  }

  // Done student has 100% progress and empty critical path
  const doneRes = await asUser({ _id: String(db.coordUser._id), role: 'coordinator', accountStatus: 'active' })(
    request(app).get(`/api/roadmap/${db.profDone.studentId}`),
  );
  assert.equal(doneRes.status, 200);
  assert.equal(doneRes.body.data.student.degreeCompleted, true);
  assert.equal(doneRes.body.data.student.percentProgress, 100);
  assert.deepEqual(doneRes.body.data.criticalPath.chain, []);
});

test('Role & access control: student cannot open another student roadmap; staff can; inactive/normal/admin blocked', async () => {
  // Unauthenticated -> 401
  assert.equal((await request(app).get('/api/roadmap/me')).status, 401);

  // Advising student requesting another student's roadmap -> 403
  const otherRes = await asUser({ _id: String(db.studentBlocked._id), role: 'advising-student', accountStatus: 'active' })(
    request(app).get(`/api/roadmap/${db.studentHealthy._id}`),
  );
  assert.equal(otherRes.status, 403);

  // Advising student requesting their own /:studentId -> 200
  const ownById = await asUser({ _id: String(db.studentBlocked._id), role: 'advising-student', accountStatus: 'active' })(
    request(app).get(`/api/roadmap/${db.studentBlocked._id}`),
  );
  assert.equal(ownById.status, 200);

  // Normal student & Administrator -> 403
  assert.equal(
    (await asUser({ _id: String(db.normUser._id), role: 'normal-student', accountStatus: 'active' })(request(app).get('/api/roadmap/me'))).status,
    403,
  );
  assert.equal(
    (await asUser({ _id: String(db.adminUser._id), role: 'administrator', accountStatus: 'active' })(request(app).get(`/api/roadmap/${db.studentBlocked._id}`))).status,
    403,
  );

  // Inactive account -> 403
  assert.equal(
    (await asUser({ _id: String(db.inactiveStudent._id), role: 'advising-student', accountStatus: 'inactive' })(request(app).get('/api/roadmap/me'))).status,
    403,
  );

  // Advisor asking for a normal student's roadmap -> 403
  assert.equal(
    (await asUser({ _id: String(db.advisorUser._id), role: 'advisor', accountStatus: 'active', advisingStatus: 'active' })(
      request(app).get(`/api/roadmap/${db.normUser._id}`),
    )).status,
    403,
  );
});

test('Edge cases: invalid or unknown studentId returns 400/404 cleanly', async () => {
  const staff = asUser({ _id: String(db.advisorUser._id), role: 'advisor', accountStatus: 'active', advisingStatus: 'active' });
  assert.equal((await staff(request(app).get('/api/roadmap/not-an-id'))).status, 400);
  assert.equal((await staff(request(app).get(`/api/roadmap/${oid()}`))).status, 404);
});
