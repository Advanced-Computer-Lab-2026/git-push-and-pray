import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import dns from 'node:dns';
import mongoose from 'mongoose';
import { env } from '../src/config/env.js';
import AcademicTerm from '../src/models/AcademicTerm.js';
import Course from '../src/models/Course.js';
import Enrollment from '../src/models/Enrollment.js';
import StudentProfile from '../src/models/StudentProfile.js';
import User from '../src/models/User.js';
import CourseRecord from '../src/models/view_advisor_failed_unattended_courses_course_record_model.js';
import {
  buildCourseGraph,
  criticalPath,
  getCourseStatuses,
  getStudentProgress,
  getUnlocks,
  gradeScale,
} from '../src/services/academicProgress/index.js';
import { isEligibleCourse } from '../src/services/mandatoryCourseSelectionService.js';

const oid = () => new mongoose.Types.ObjectId();
const db = {};

before(async () => {
  assert.ok(env.mongoDbName.startsWith('guc_test_'), 'refusing to run outside a guc_test_ database');
  if (env.mongoDnsServers.length > 0) dns.setServers(env.mongoDnsServers);
  await mongoose.connect(env.mongoUri, { dbName: env.mongoDbName, serverSelectionTimeoutMS: 15000 });
  await mongoose.connection.dropDatabase();

  const pastTerm = await AcademicTerm.create({ academicYear: '2025/2026', season: 'Winter', status: 'Completed' });
  const activeTerm = await AcademicTerm.create({ academicYear: '2026/2027', season: 'Spring', status: 'Active' });

  const c1 = await Course.create({
    code: 'CSEN 102', codeKey: 'csen 102', name: 'Intro to CS', creditHours: 6, courseType: 'core',
    faculty: 'MET', major: 'All', recommendedSemester: 1, offeringSeasons: ['Winter', 'Spring'], prerequisites: [],
  });
  const c2 = await Course.create({
    code: 'CSEN 202', codeKey: 'csen 202', name: 'Programming', creditHours: 6, courseType: 'core',
    faculty: 'MET', major: 'All', recommendedSemester: 2, offeringSeasons: ['Winter', 'Spring'], prerequisites: ['CSEN 102'],
  });
  const c3 = await Course.create({
    code: 'CSEN 301', codeKey: 'csen 301', name: 'Data Structures', creditHours: 6, courseType: 'core',
    faculty: 'CS', major: 'CS', recommendedSemester: 3, offeringSeasons: ['Winter', 'Spring'], prerequisites: ['CSEN 202'],
  });
  const c4 = await Course.create({
    code: 'CSEN 602', codeKey: 'csen 602', name: 'Operating Systems', creditHours: 4, courseType: 'core',
    faculty: 'CS', major: 'CS', recommendedSemester: 6, offeringSeasons: ['Spring'], prerequisites: ['CSEN 301'],
  });
  const c5 = await Course.create({
    code: 'CSEN 502', codeKey: 'csen 502', name: 'Theory of Computation', creditHours: 6, courseType: 'core',
    faculty: 'CS', major: 'CS', recommendedSemester: 5, offeringSeasons: ['Winter'], prerequisites: ['CSEN 202'],
  });

  const user = await User.create({
    _id: oid(), fullName: 'Progress Student', email: 'progress@student.guc.edu.eg',
    role: 'advising-student', passwordHash: 'x', accountStatus: 'active',
  });
  const profile = await StudentProfile.create({
    user: user._id, studentId: '55-90001', studentType: 'Advising Student',
    major: 'CS', faculty: 'MET', currentSemester: 5, gpa: 2.4, academicStanding: 'Good Standing',
  });

  await Enrollment.create({ student: user._id, course: c1._id, term: pastTerm._id, groupNumber: 1, status: 'completed', grade: 'A' });
  await Enrollment.create({ student: user._id, course: c2._id, term: activeTerm._id, groupNumber: 1, status: 'registered', grade: '' });
  await CourseRecord.create({ student: profile._id, course: c5._id, term: pastTerm._id, attemptType: 'regular', gradePercentage: null, mandatoryReasons: ['unattended'] });

  db.user = user;
  db.profile = profile;
  db.activeTerm = activeTerm;
  db.courses = [c1, c2, c3, c4, c5];
});

after(async () => {
  if (env.mongoDbName.startsWith('guc_test_')) await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

test('academicProgress DB integration: progress, graph, statuses, unlocks, and critical path', async () => {
  const progress = await getStudentProgress(String(db.user._id));
  assert.equal(progress.completedHours, 6);
  assert.equal(progress.gpa, 2.4);
  assert.equal(progress.currentSemester, 5);
  assert.deepEqual(progress.inProgressCourses.map((c) => c.code), ['CSEN 202']);
  assert.deepEqual(progress.unattendedCourses.map((c) => c.code), ['CSEN 502']);

  const graph = await buildCourseGraph('CS');
  assert.equal(graph.nodes.length, 5);
  assert.equal(graph.dataWarnings.length, 0);

  const unlocks = await getUnlocks('CSEN 202', 'CS');
  assert.deepEqual(unlocks.codes, ['CSEN 301', 'CSEN 502', 'CSEN 602']);

  const statuses = await getCourseStatuses(String(db.user._id));
  assert.equal(statuses.byCode.get('CSEN 102').status, 'completed');
  assert.equal(statuses.byCode.get('CSEN 202').status, 'in_progress');
  assert.equal(statuses.byCode.get('CSEN 301').status, 'locked');
  assert.deepEqual(statuses.byCode.get('CSEN 301').missingPrereqs, ['CSEN 202']);

  const passedLookup = new Set([String(db.courses[0]._id), 'csen 102']);
  assert.equal(
    statuses.byCode.get('CSEN 301').eligibleThisSemester,
    isEligibleCourse(db.courses[2], db.profile, db.activeTerm, passedLookup),
  );

  const cp = await criticalPath(String(db.user._id));
  assert.deepEqual(cp.chain, ['CSEN 301', 'CSEN 602']);
  assert.equal(cp.minTermsRequired, 4); // Spring (in progress CSEN 202) -> Summer -> Winter (CSEN 301) -> Spring (CSEN 602)

  const scale = await gradeScale.loadGradeScaleConfig();
  assert.equal(scale.points.length, 12);
});
