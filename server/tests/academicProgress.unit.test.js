import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCourseGraphFromCourses,
  computeCourseStatusesFromData,
  computeCriticalPath,
  computeStudentProgressFromData,
  getUnlocksFromGraph,
  gradeScale,
} from '../src/services/academicProgress/index.js';
import { isEligibleCourse } from '../src/services/mandatoryCourseSelectionService.js';

const sampleCourses = [
  { _id: 'c1', code: 'CSEN 102', name: 'Intro to CS', creditHours: 6, courseType: 'core', major: 'All', recommendedSemester: 1, offeringSeasons: ['Winter', 'Spring'], prerequisites: [] },
  { _id: 'c2', code: 'CSEN 202', name: 'Intro to Programming', creditHours: 6, courseType: 'core', major: 'All', recommendedSemester: 2, offeringSeasons: ['Winter', 'Spring'], prerequisites: ['CSEN 102'] },
  { _id: 'c3', code: 'CSEN 301', name: 'Data Structures', creditHours: 6, courseType: 'core', major: 'All', recommendedSemester: 3, offeringSeasons: ['Winter', 'Spring'], prerequisites: ['CSEN 102', 'CSEN 202'] },
  { _id: 'c4', code: 'CSEN 602', name: 'Operating Systems', creditHours: 4, courseType: 'core', major: 'All', recommendedSemester: 6, offeringSeasons: ['Spring'], prerequisites: ['CSEN 301'] },
  { _id: 'c5', code: 'CSEN 1003', name: 'Compiler', creditHours: 4, courseType: 'core', major: 'CS', recommendedSemester: 10, offeringSeasons: ['Spring'], prerequisites: ['CSEN 502'] },
  { _id: 'c6', code: 'CSEN 502', name: 'Theory of Computation', creditHours: 6, courseType: 'core', major: 'CS', recommendedSemester: 5, offeringSeasons: ['Winter'], prerequisites: ['CSEN 202'] },
  { _id: 'c7', code: 'DMET 502', name: 'Computer Graphics', creditHours: 6, courseType: 'core', major: 'DMET', recommendedSemester: 5, additionalCohorts: [{ major: 'CS', semester: 7 }], offeringSeasons: ['Winter', 'Spring'], prerequisites: ['CSEN 202', 'CSEN 301'] },
  { _id: 'c8', code: 'DMET 702', name: 'Visualization', creditHours: 7, courseType: 'core', major: 'DMET', recommendedSemester: 7, offeringSeasons: ['Winter'], prerequisites: ['CSEN 202', 'CSEN 301', 'DMET 502'] },
  { _id: 'c9', code: 'AS 102', name: 'English', creditHours: 2, courseType: 'huma', major: 'All', recommendedSemester: 1, offeringSeasons: ['Spring', 'Summer'], prerequisites: [] },
];

test('gradeScale holds the 12-point German scale, conversions, and repeated-course rule', async () => {
  const config = await gradeScale.loadGradeScaleConfig();
  assert.deepEqual(config.points, [0.7, 1.0, 1.3, 1.7, 2.0, 2.3, 2.7, 3.0, 3.3, 3.7, 4.0, 5.0]);
  assert.equal(gradeScale.isPassingPoint(4.0), true);
  assert.equal(gradeScale.isPassingPoint(5.0), false);
  assert.equal(gradeScale.letterToGradePoint('A+'), 0.7);
  assert.equal(gradeScale.letterToGradePoint('FA'), 5.0);
  assert.equal(gradeScale.percentageToGradePoint('49%'), 5.0);
  assert.equal(gradeScale.percentageToGradePoint(95), 0.7);
  assert.equal(gradeScale.snapToGradeScale(2.1, config.scale, { direction: 'best_at_or_below' }), 2.0);
  assert.equal(gradeScale.snapToGradeScale(2.1, config.scale, { direction: 'worst_at_or_above' }), 2.3);

  const retakeSummary = gradeScale.applyRepeatedCourseRule([
    { courseKey: 'CSEN 301', creditHours: 6, gradePoint: 5.0 },
    { courseKey: 'CSEN 102', creditHours: 6, gradePoint: 1.0 },
    { courseKey: 'CSEN 301', creditHours: 6, gradePoint: 2.0 },
  ]);
  assert.equal(retakeSummary.rule.mode, 'latest_attempt_replaces');
  assert.equal(retakeSummary.totalGpaHours, 12);
  assert.equal(retakeSummary.computedGpa, 1.5);
});

test('buildCourseGraphFromCourses filters by major, handles additionalCohorts, and reports missing/cycle warnings', () => {
  const csGraph = buildCourseGraphFromCourses(sampleCourses, 'CS');
  assert.equal(csGraph.dataWarnings.length, 0);
  assert.ok(csGraph.nodeByCode.has('CSEN 1003'));
  assert.ok(csGraph.nodeByCode.has('DMET 502')); // included via additionalCohorts
  assert.equal(csGraph.nodeByCode.get('DMET 502').semester, 7);
  assert.ok(!csGraph.nodeByCode.has('DMET 702'));

  // Missing prerequisite + formatting drift + cycle should produce warnings without throwing
  const brokenCourses = [
    { _id: 'a', code: 'TEST 101', name: 'A', creditHours: 3, major: 'All', prerequisites: ['TEST 102', 'UNKNOWN 999'] },
    { _id: 'b', code: 'TEST 102', name: 'B', creditHours: 3, major: 'All', prerequisites: ['TEST101'] },
  ];
  const brokenGraph = buildCourseGraphFromCourses(brokenCourses, 'CS');
  assert.ok(brokenGraph.dataWarnings.some((w) => w.type === 'missing_prerequisite' && w.prerequisiteRef === 'UNKNOWN 999'));
  assert.ok(brokenGraph.dataWarnings.some((w) => w.type === 'code_format_drift' && w.resolvedCode === 'TEST 101'));
  assert.ok(brokenGraph.dataWarnings.some((w) => w.type === 'cycle'));
});

test('getUnlocksFromGraph returns direct and transitive unlocks and tolerates cycles', () => {
  const csGraph = buildCourseGraphFromCourses(sampleCourses, 'CS');
  const unlocks = getUnlocksFromGraph(csGraph, 'CSEN 202');
  assert.equal(unlocks.found, true);
  assert.deepEqual(unlocks.direct.map((c) => c.code), ['CSEN 301', 'CSEN 502', 'DMET 502']);
  assert.deepEqual(unlocks.codes, ['CSEN 301', 'CSEN 502', 'DMET 502', 'CSEN 602', 'CSEN 1003']);

  const missing = getUnlocksFromGraph(csGraph, 'NOPE 999');
  assert.equal(missing.found, false);
  assert.deepEqual(missing.codes, []);
});

test('computeStudentProgressFromData and computeCourseStatusesFromData match eligible-course rules', () => {
  const profile = {
    _id: 'prof1',
    user: 'user1',
    studentId: '55-10001',
    major: 'CS',
    faculty: 'MET',
    currentSemester: 5,
    gpa: 2.3,
    academicStanding: 'Good Standing',
    approvedMandatoryCourseRemovals: [],
  };
  const user = { _id: 'user1', fullName: 'Test Student', email: 'test@student.guc.edu.eg', role: 'advising-student' };
  const term = { _id: 't1', season: 'Spring', academicYear: '2026/2027' };

  const results = [
    { course: sampleCourses[0], passed: true, grade: 'A', term: 'Winter 2025/2026', season: 'Winter', academicYear: '2025/2026' },
    { course: sampleCourses[1], passed: false, grade: 'F', term: 'Spring 2025/2026', season: 'Spring', academicYear: '2025/2026' },
  ];
  const progress = computeStudentProgressFromData({
    profile,
    user,
    results,
    currentCourses: [{ courseId: 'c9', code: 'AS 102', name: 'English', creditHours: 2, term: 'Spring 2026/2027' }],
    mandatoryCandidates: [
      { ...sampleCourses[1], mandatoryReasons: ['failed'] },
    ],
    majorCourses: sampleCourses,
  });

  assert.equal(progress.completedHours, 6);
  assert.deepEqual(progress.completedCourses.map((c) => c.code), ['CSEN 102']);
  assert.deepEqual(progress.inProgressCourses.map((c) => c.code), ['AS 102']);
  assert.deepEqual(progress.failedCourses.map((c) => c.code), ['CSEN 202']);

  const graph = buildCourseGraphFromCourses(sampleCourses, 'CS');
  const statuses = computeCourseStatusesFromData({ graph, progress, profile, term });

  assert.equal(statuses.byCode.get('CSEN 102').status, 'completed');
  assert.equal(statuses.byCode.get('AS 102').status, 'in_progress');
  assert.equal(statuses.byCode.get('CSEN 202').status, 'failed');
  assert.equal(statuses.byCode.get('CSEN 301').status, 'locked');
  assert.deepEqual(statuses.byCode.get('CSEN 301').missingPrereqs, ['CSEN 202']);

  // Verify parity with isEligibleCourse for every course in the student's current semester range
  const passedLookup = new Set(['c1', 'csen 102']);
  for (const statusItem of statuses.courses) {
    if (statusItem.semester != null && statusItem.semester <= profile.currentSemester) {
      const courseDoc = sampleCourses.find((c) => c.code === statusItem.code);
      const expectedEligible = isEligibleCourse(courseDoc, profile, term, passedLookup);
      if (['completed', 'in_progress', 'failed'].includes(statusItem.status)) continue;
      assert.equal(statusItem.status === 'available', expectedEligible, `Parity mismatch for ${statusItem.code}`);
    }
  }
});

test('computeCriticalPath computes longest prerequisite chain respecting offering seasons and in-progress courses', () => {
  const csGraph = buildCourseGraphFromCourses(sampleCourses, 'CS');

  // CSEN 202 (Winter/Spring) -> CSEN 502 (Winter only!) -> CSEN 1003 (Spring only!)
  // Starting Spring 2026/2027 (offset 0):
  //   CSEN 202 at Spring 2026/2027 (offset 0)
  //   CSEN 502 waits for Winter 2027/2028 (offset 2, skips Summer)
  //   CSEN 1003 waits for Spring 2027/2028 (offset 3)
  const cp = computeCriticalPath({
    graph: csGraph,
    remainingCodes: ['CSEN 202', 'CSEN 301', 'CSEN 502', 'CSEN 602', 'CSEN 1003'],
    startTerm: { season: 'Spring', academicYear: '2026/2027' },
  });
  assert.deepEqual(cp.chain, ['CSEN 202', 'CSEN 502', 'CSEN 1003']);
  assert.equal(cp.length, 3);
  assert.equal(cp.minTermsRequired, 4);
  assert.deepEqual(cp.earliestGraduationTerm, { offset: 3, season: 'Spring', academicYear: '2027/2028' });

  // When CSEN 202 is in_progress in Spring 2026/2027 (offset 0), CSEN 502 still waits for Winter 2027/2028 (offset 2).
  const cpInProgress = computeCriticalPath({
    graph: csGraph,
    remainingCodes: ['CSEN 502', 'CSEN 1003'],
    inProgressCodes: ['CSEN 202'],
    startTerm: { season: 'Spring', academicYear: '2026/2027' },
  });
  assert.deepEqual(cpInProgress.chain, ['CSEN 502', 'CSEN 1003']);
  assert.equal(cpInProgress.minTermsRequired, 4);

  // Completed degree -> empty critical path
  const done = computeCriticalPath({ graph: csGraph, remainingCodes: [] });
  assert.equal(done.minTermsRequired, 0);
  assert.deepEqual(done.chain, []);
});

test('computeStudentProgressFromData orders retakes chronologically and self-prerequisites do not lock courses', () => {
  const selfLoopCourse = {
    _id: 'c_self',
    code: 'SELF 101',
    name: 'Self Loop Course',
    creditHours: 4,
    courseType: 'core',
    major: 'CS',
    recommendedSemester: 1,
    offeringSeasons: ['Spring'],
    prerequisites: ['SELF 101'],
  };
  const courses = [...sampleCourses, selfLoopCourse];
  const graph = buildCourseGraphFromCourses(courses, 'CS');
  assert.ok(graph.dataWarnings.some((w) => w.type === 'self_prerequisite' && w.courseCode === 'SELF 101'));

  const profile = {
    _id: 'prof2',
    user: 'user2',
    studentId: '58-10002',
    major: 'CS',
    faculty: 'MET',
    currentSemester: 5,
    gpa: 1.7,
    academicStanding: 'Good Standing',
  };
  const term = { _id: 't1', season: 'Spring', academicYear: '2026/2027' };

  // Newer passing retake listed before older passing/failing attempt -> latest term wins.
  const results = [
    { course: sampleCourses[0], passed: true, grade: 'A', term: 'Spring 2025/2026', season: 'Spring', academicYear: '2025/2026' },
    { course: sampleCourses[0], passed: true, grade: 'C', term: 'Winter 2025/2026', season: 'Winter', academicYear: '2025/2026' },
  ];
  const progress = computeStudentProgressFromData({ profile, results, majorCourses: courses });
  assert.equal(progress.completedCourses[0].grade, 'A');
  assert.equal(progress.completedCourses[0].gradePoint, 1.0);

  const statuses = computeCourseStatusesFromData({ graph, progress, profile, term });
  assert.equal(statuses.byCode.get('SELF 101').status, 'available');
});
