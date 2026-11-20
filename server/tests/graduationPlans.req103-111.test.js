// Requirements 103-111: graduation plans and exit-exam requests.
// Covers draft privacy (106), updates/deletes while draft (104/105), submission
// validation (103/107), exit-exam eligibility and Coordinator decisions (108/109),
// the submitted-plan listings (110) and Coordinator filters (111).
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import dns from 'node:dns';
import mongoose from 'mongoose';
import request from 'supertest';
import app from '../src/app.js';
import { env } from '../src/config/env.js';
import { createMockToken } from '../src/middleware/authMiddleware.js';
import GraduationPlan from '../src/models/GraduationPlan.js';
import ExitExamRequest from '../src/models/ExitExamRequest.js';

const oid = () => new mongoose.Types.ObjectId();

const users = {
  advisor1: { _id: oid(), role: 'advisor', email: 'ad1@guc.edu.eg', fullName: 'Advisor One' },
  advisor2: { _id: oid(), role: 'advisor', email: 'ad2@guc.edu.eg', fullName: 'Advisor Two' },
  coordinator: { _id: oid(), role: 'coordinator', email: 'co@guc.edu.eg', fullName: 'Coordinator' },
  student1: { _id: oid(), role: 'advising-student', email: 's1@student.guc.edu.eg', fullName: 'Student One' },
  student2: { _id: oid(), role: 'advising-student', email: 's2@student.guc.edu.eg', fullName: 'Student Two' },
  normal: { _id: oid(), role: 'normal-student', email: 'n1@student.guc.edu.eg', fullName: 'Normal One' },
};

const tokenFor = (user) =>
  `Bearer ${createMockToken({
    _id: String(user._id),
    id: String(user._id),
    role: user.role,
    email: user.email,
    fullName: user.fullName,
    accountStatus: 'active',
    advisingStatus: user.role === 'advisor' ? 'active' : undefined,
  })}`;

const PLAN_TERMS = [
  { season: 'Winter', academicYear: '2026/2027' },
  { season: 'Spring', academicYear: '2026/2027' },
  { season: 'Summer', academicYear: '2026/2027' },
];
const assignment = (courseId, index) => ({
  courseId: String(courseId),
  season: PLAN_TERMS[index].season,
  academicYear: PLAN_TERMS[index].academicYear,
});

const db = {};

before(async () => {
  assert.ok(env.mongoDbName.startsWith('guc_test_'), 'refusing to run outside a guc_test_ database');
  if (env.mongoDnsServers.length > 0) dns.setServers(env.mongoDnsServers);
  await mongoose.connect(env.mongoUri, { dbName: env.mongoDbName, serverSelectionTimeoutMS: 15000 });
  await mongoose.connection.dropDatabase();
  await GraduationPlan.init();
  await ExitExamRequest.init();
  await seed();
});

after(async () => {
  if (env.mongoDbName.startsWith('guc_test_')) await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

async function seed() {
  const collection = (name) => mongoose.connection.db.collection(name);

  for (const user of Object.values(users)) {
    await collection('users').insertOne({
      _id: user._id,
      fullName: user.fullName,
      email: user.email,
      role: user.role,
      accountStatus: 'active',
      passwordHash: 'x',
      ...(user.role === 'advisor' ? { advisingStatus: 'active' } : {}),
    });
  }

  // Terms: one Completed pair for transcript rows plus upcoming plan terms.
  const past = { _id: oid(), season: 'Winter', academicYear: '2024/2025', status: 'Completed' };
  await collection('academicterms').insertMany([
    past,
    ...PLAN_TERMS.map((term) => ({ _id: oid(), ...term, status: 'Upcoming' })),
  ]);

  // Curriculum for major CS.
  const courses = {};
  const defs = [
    ['csen101', 'CSEN 101', 3, ['Winter'], []],
    ['csen102', 'CSEN 102', 3, ['Winter', 'Spring'], ['CSEN 101']],
    ['math201', 'MATH 201', 3, ['Winter', 'Spring'], []],
    ['phys202', 'PHYS 202', 4, ['Winter', 'Spring'], []],
    ['huma101', 'HUMA 101', 2, ['Fall'], []], // not placeable in Winter/Spring/Summer
    ['comp301', 'COMP 301', 3, ['Winter', 'Spring', 'Summer'], ['MATH 201']],
    ['csen401', 'CSEN 401', 20, ['Spring', 'Summer'], []], // prerequisite COMP 301 stored as an id
  ];
  for (const [key, code, creditHours, offeringSeasons, prerequisites] of defs) {
    const _id = oid();
    courses[key] = { _id, code, creditHours };
    await collection('courses').insertOne({
      _id,
      code,
      codeKey: code.toLowerCase(),
      name: `${code} test course`,
      creditHours,
      courseType: 'core',
      faculty: 'CS',
      major: 'CS',
      recommendedSemester: 5,
      offeringSeasons,
      prerequisites,
    });
  }
  await collection('courses').updateOne(
    { _id: courses.csen401._id },
    { $set: { prerequisites: [String(courses.comp301._id), 'MATH 201'] } },
  );

  db.courses = courses;
  db.pastTerm = past;

  // Student 1: passed everything except HUMA 101 (failed) plus the two
  // unattempted courses COMP 301 and CSEN 401.
  db.profile1 = oid();
  db.profile2 = oid();
  await collection('studentprofiles').insertMany([
    {
      _id: db.profile1,
      user: users.student1._id,
      studentId: '21-10001',
      studentType: 'Advising',
      major: 'CS',
      faculty: 'CS',
      currentSemester: 8,
      gpa: 2.5,
      academicStanding: 'Good Standing',
      pendingRequestTypes: [],
      approvedMandatoryCourseRemovals: [],
    },
    {
      _id: db.profile2,
      user: users.student2._id,
      studentId: '21-10002',
      studentType: 'Advising',
      major: 'CS',
      faculty: 'CS',
      currentSemester: 8,
      gpa: 2.5,
      academicStanding: 'Good Standing',
      pendingRequestTypes: [],
      // HUMA 101 was removed from student 2's requirements (Req 68).
      approvedMandatoryCourseRemovals: [courses.huma101._id],
    },
  ]);

  const enrollment = (student, course, grade) => ({
    student,
    course: course._id,
    term: past._id,
    groupNumber: 1,
    status: 'completed',
    grade,
  });
  await collection('enrollments').insertMany([
    enrollment(users.student1._id, courses.csen101, 'A'),
    enrollment(users.student1._id, courses.csen102, 'B'),
    enrollment(users.student1._id, courses.math201, 'B'),
    enrollment(users.student1._id, courses.phys202, 'C'),
    enrollment(users.student1._id, courses.huma101, 'F'),
    // Student 2 failed nothing but attempted nothing either.
  ]);
}

// --- Reqs 103 (builder data) + 106 (create as private draft) ---
test('GET remaining exposes failed courses, seasons and next terms', async () => {
  const res = await request(app)
    .get(`/api/graduation/students/${db.profile1}/remaining`)
    .set('Authorization', tokenFor(users.advisor1));
  assert.equal(res.status, 200, res.body.message);
  const { remainingCourses, failedRemainingCourses, nextTerms } = res.body.data;
  const codes = remainingCourses.map((course) => course.code).sort();
  assert.deepEqual(codes, ['COMP 301', 'CSEN 401', 'HUMA 101']);
  assert.deepEqual(failedRemainingCourses.map((course) => course.code), ['HUMA 101']);
  const huma = remainingCourses.find((course) => course.code === 'HUMA 101');
  assert.equal(huma.failed, true);
  assert.deepEqual(huma.allowedSeasons, []); // Fall-only
  assert.equal(nextTerms.length, 3);
});

test('drafts are private to their creating Advisor (Req 106)', async () => {
  const created = await request(app)
    .post('/api/graduation/plans')
    .set('Authorization', tokenFor(users.advisor1))
    .send({ studentId: String(db.profile1), terms: PLAN_TERMS, assignments: [] });
  assert.equal(created.status, 201);
  assert.equal(created.body.data.plan.status, 'Draft');
  db.draft1 = created.body.data.plan.id;

  const other = await request(app)
    .get('/api/graduation/plans')
    .set('Authorization', tokenFor(users.advisor2));
  assert.equal(other.status, 200);
  assert.ok(!other.body.data.plans.some((plan) => plan.id === db.draft1));

  const otherDetail = await request(app)
    .get(`/api/graduation/plans/${db.draft1}`)
    .set('Authorization', tokenFor(users.advisor2));
  assert.equal(otherDetail.status, 404);

  const coordinatorList = await request(app)
    .get('/api/graduation/plans')
    .set('Authorization', tokenFor(users.coordinator));
  assert.equal(coordinatorList.status, 200);
  assert.ok(!coordinatorList.body.data.plans.some((plan) => plan.id === db.draft1), 'drafts excluded from Coordinator view');

  const own = await request(app)
    .get('/api/graduation/plans')
    .set('Authorization', tokenFor(users.advisor1));
  assert.ok(own.body.data.plans.some((plan) => plan.id === db.draft1));
});

// --- Req 104: update own draft; other advisors and submitted plans cannot ---
test('draft update rules (Req 104)', async () => {
  const update = await request(app)
    .put(`/api/graduation/plans/${db.draft1}`)
    .set('Authorization', tokenFor(users.advisor1))
    .send({
      terms: PLAN_TERMS,
      assignments: [assignment(db.courses.comp301._id, 0), assignment(db.courses.csen401._id, 1)],
    });
  assert.equal(update.status, 200, update.body.message);
  assert.equal(update.body.data.plan.assignments.length, 2);

  const foreign = await request(app)
    .put(`/api/graduation/plans/${db.draft1}`)
    .set('Authorization', tokenFor(users.advisor2))
    .send({ assignments: [] });
  assert.equal(foreign.status, 403);
});

// --- Req 107 + 103 rules: submission validation ---
test('submission enforces coverage, seasons, prerequisites and hour limits (Reqs 103/107)', async () => {
  // Incomplete: HUMA 101 unassigned and no approved exit exam yet.
  const incomplete = await request(app)
    .post(`/api/graduation/plans/${db.draft1}/submit`)
    .set('Authorization', tokenFor(users.advisor1));
  assert.equal(incomplete.status, 422);
  assert.ok(incomplete.body.data.errors.some((e) => e.field === 'coverage' && e.message.includes('HUMA 101')));

  // Season violation: COMP 301 is not offered in Spring (Winter/Summer only).
  // Season violation: HUMA 101 is only offered in Fall, never in a plan term.
  const seasonBad = await request(app)
    .put(`/api/graduation/plans/${db.draft1}`)
    .set('Authorization', tokenFor(users.advisor1))
    .send({
      terms: PLAN_TERMS,
      assignments: [
        assignment(db.courses.huma101._id, 0),
        assignment(db.courses.comp301._id, 0),
        assignment(db.courses.csen401._id, 1),
      ],
    });
  assert.equal(seasonBad.status, 200);
  const seasonSubmit = await request(app)
    .post(`/api/graduation/plans/${db.draft1}/submit`)
    .set('Authorization', tokenFor(users.advisor1));
  assert.equal(seasonSubmit.status, 422);
  assert.ok(seasonSubmit.body.data.errors.some((e) => e.field === 'seasons'));

  // Prerequisite order: CSEN 401 requires COMP 301 in an earlier term.
  await request(app)
    .put(`/api/graduation/plans/${db.draft1}`)
    .set('Authorization', tokenFor(users.advisor1))
    .send({
      terms: PLAN_TERMS,
      assignments: [assignment(db.courses.comp301._id, 2), assignment(db.courses.csen401._id, 1)],
    });
  const prereqSubmit = await request(app)
    .post(`/api/graduation/plans/${db.draft1}/submit`)
    .set('Authorization', tokenFor(users.advisor1));
  assert.equal(prereqSubmit.status, 422);
  assert.ok(prereqSubmit.body.data.errors.some((e) => e.field === 'prerequisites'));

  // Credit-hour limit: student 2 draft with everything crammed into one term.
  const crowded = await request(app)
    .post('/api/graduation/plans')
    .set('Authorization', tokenFor(users.advisor2))
    .send({
      studentId: String(db.profile2),
      terms: PLAN_TERMS,
      assignments: ['csen101', 'csen102', 'math201', 'phys202', 'comp301', 'csen401'].map((key) =>
        assignment(db.courses[key]._id, 0),
      ),
    });
  assert.equal(crowded.status, 201);
  db.crowded = crowded.body.data.plan.id;
  const crowdedSubmit = await request(app)
    .post(`/api/graduation/plans/${db.crowded}/submit`)
    .set('Authorization', tokenFor(users.advisor2));
  assert.equal(crowdedSubmit.status, 422);
  assert.ok(crowdedSubmit.body.data.errors.some((e) => e.field === 'creditHours'));

  // Also unassigned coverage for the crowded plan: it lacks csen401.
});

// --- Req 108: exit-exam request eligibility ---
test('exit-exam requests require exactly one failed remaining course (Req 108)', async () => {
  const wrongCourse = await request(app)
    .post(`/api/graduation/students/${db.profile1}/exit-exam-requests`)
    .set('Authorization', tokenFor(users.advisor1))
    .send({ courseId: String(db.courses.comp301._id), reason: 'Repeated too many times.' });
  assert.equal(wrongCourse.status, 422);

  const noReason = await request(app)
    .post(`/api/graduation/students/${db.profile1}/exit-exam-requests`)
    .set('Authorization', tokenFor(users.advisor1))
    .send({ courseId: String(db.courses.huma101._id), reason: '  ' });
  assert.equal(noReason.status, 400);

  const created = await request(app)
    .post(`/api/graduation/students/${db.profile1}/exit-exam-requests`)
    .set('Authorization', tokenFor(users.advisor1))
    .send({
      courseId: String(db.courses.huma101._id),
      reason: 'HUMA 101 is only offered in Fall; it cannot be repeated before graduation.',
    });
  assert.equal(created.status, 201, created.body.message);
  assert.equal(created.body.data.request.status, 'Pending');
  db.exam1 = created.body.data.request.id;

  // Pending duplicates are rejected even from another Advisor.
  const duplicate = await request(app)
    .post(`/api/graduation/students/${db.profile1}/exit-exam-requests`)
    .set('Authorization', tokenFor(users.advisor2))
    .send({ courseId: String(db.courses.huma101._id), reason: 'Same course again.' });
  assert.equal(duplicate.status, 409);

  // A student with zero failed remaining courses is not eligible.
  const ineligible = await request(app)
    .post(`/api/graduation/students/${db.profile2}/exit-exam-requests`)
    .set('Authorization', tokenFor(users.advisor2))
    .send({ courseId: String(db.courses.csen101._id), reason: 'Not failed.' });
  assert.equal(ineligible.status, 422);

  // Students cannot request exit exams.
  const asStudent = await request(app)
    .post(`/api/graduation/students/${db.profile1}/exit-exam-requests`)
    .set('Authorization', tokenFor(users.student1))
    .send({ courseId: String(db.courses.huma101._id), reason: 'Self request.' });
  assert.equal(asStudent.status, 403);
});

// --- Req 109: Coordinator decisions need a response note ---
test('Coordinator approves and rejects exit-exam requests with notes (Req 109)', async () => {
  const withoutNote = await request(app)
    .post(`/api/graduation/exit-exam-requests/${db.exam1}/approve`)
    .set('Authorization', tokenFor(users.coordinator))
    .send({});
  assert.equal(withoutNote.status, 400);

  const advisorAttempt = await request(app)
    .post(`/api/graduation/exit-exam-requests/${db.exam1}/approve`)
    .set('Authorization', tokenFor(users.advisor1))
    .send({ responseNote: 'Self approval.' });
  assert.equal(advisorAttempt.status, 403);

  const rejectWrong = await request(app)
    .post(`/api/graduation/exit-exam-requests/${db.exam1}/reject`)
    .set('Authorization', tokenFor(users.coordinator))
    .send({ responseNote: 'Not placeable.' });
  assert.equal(rejectWrong.status, 200);
  db.examRejected = rejectWrong.body.data.request.id;

  // Decided requests cannot be reviewed twice.
  const again = await request(app)
    .post(`/api/graduation/exit-exam-requests/${db.exam1}/approve`)
    .set('Authorization', tokenFor(users.coordinator))
    .send({ responseNote: 'Now approved.' });
  assert.equal(again.status, 409);

  // The Advisor may submit a fresh request after a rejection; approve it.
  const resubmit = await request(app)
    .post(`/api/graduation/students/${db.profile1}/exit-exam-requests`)
    .set('Authorization', tokenFor(users.advisor1))
    .send({ courseId: String(db.courses.huma101._id), reason: 'Still only offered in Fall.' });
  assert.equal(resubmit.status, 201);
  db.exam2 = resubmit.body.data.request.id;

  const approve = await request(app)
    .post(`/api/graduation/exit-exam-requests/${db.exam2}/approve`)
    .set('Authorization', tokenFor(users.coordinator))
    .send({ responseNote: 'Approved: the exit exam may represent HUMA 101.' });
  assert.equal(approve.status, 200, approve.body.message);
  assert.equal(approve.body.data.request.status, 'Approved');

  const mine = await request(app)
    .get('/api/graduation/exit-exam-requests/mine')
    .set('Authorization', tokenFor(users.advisor1));
  assert.equal(mine.status, 200);
  assert.equal(mine.body.data.requests.length, 2);

  const coordinatorList = await request(app)
    .get('/api/graduation/exit-exam-requests')
    .set('Authorization', tokenFor(users.coordinator));
  assert.equal(coordinatorList.status, 200);
  assert.ok(coordinatorList.body.data.total >= 2);

  // The student profile loses the pending Exit Exam marker once decided.
  const profile = await mongoose.connection.db
    .collection('studentprofiles')
    .findOne({ _id: db.profile1 });
  assert.ok(!profile.pendingRequestTypes.includes('Exit Exam'));
});

// --- Reqs 103/107: an approved exit exam releases the single failed course ---
test('submission succeeds with all valid placements plus the exam-covered course (Reqs 103/107)', async () => {
  const fixed = await request(app)
    .put(`/api/graduation/plans/${db.draft1}`)
    .set('Authorization', tokenFor(users.advisor1))
    .send({
      terms: PLAN_TERMS,
      assignments: [assignment(db.courses.comp301._id, 0), assignment(db.courses.csen401._id, 1)],
    });
  assert.equal(fixed.status, 200);

  const submitted = await request(app)
    .post(`/api/graduation/plans/${db.draft1}/submit`)
    .set('Authorization', tokenFor(users.advisor1));
  assert.equal(submitted.status, 200, submitted.body.message);
  assert.equal(submitted.body.data.plan.status, 'Submitted');
  assert.ok(submitted.body.data.plan.submittedAt);
  assert.equal(submitted.body.data.plan.exitExamOverride.courseCode, 'HUMA 101');

  // Read-only after submission (Req 107).
  const tooLate = await request(app)
    .put(`/api/graduation/plans/${db.draft1}`)
    .set('Authorization', tokenFor(users.advisor1))
    .send({ assignments: [] });
  assert.equal(tooLate.status, 409);
  const deleteTooLate = await request(app)
    .delete(`/api/graduation/plans/${db.draft1}`)
    .set('Authorization', tokenFor(users.advisor1));
  assert.equal(deleteTooLate.status, 409);
  const resubmit = await request(app)
    .post(`/api/graduation/plans/${db.draft1}/submit`)
    .set('Authorization', tokenFor(users.advisor1));
  assert.equal(resubmit.status, 409);
});

// --- Req 105: delete own draft only ---
test('draft deletion rules (Req 105)', async () => {
  const foreign = await request(app)
    .delete(`/api/graduation/plans/${db.crowded}`)
    .set('Authorization', tokenFor(users.advisor1));
  assert.equal(foreign.status, 403);

  const mine = await request(app)
    .delete(`/api/graduation/plans/${db.crowded}`)
    .set('Authorization', tokenFor(users.advisor2));
  assert.equal(mine.status, 200);
  assert.equal(await GraduationPlan.countDocuments({ _id: db.crowded }), 0);
});

// --- Reqs 110/111: listings, role scope and Coordinator filters ---
test('Advisor submits a second complete plan; listings and filters behave (Reqs 110/111)', async () => {
  const plan2 = await request(app)
    .post('/api/graduation/plans')
    .set('Authorization', tokenFor(users.advisor2))
    .send({
      studentId: String(db.profile2),
      terms: PLAN_TERMS,
      assignments: [
        assignment(db.courses.csen101._id, 0),
        assignment(db.courses.csen102._id, 1),
        assignment(db.courses.math201._id, 0),
        assignment(db.courses.phys202._id, 0),
        assignment(db.courses.comp301._id, 1),
        assignment(db.courses.csen401._id, 2),
      ],
    });
  assert.equal(plan2.status, 201);
  const submitted2 = await request(app)
    .post(`/api/graduation/plans/${plan2.body.data.plan.id}/submit`)
    .set('Authorization', tokenFor(users.advisor2));
  assert.equal(submitted2.status, 200, submitted2.body.message);

  const advisor1View = await request(app)
    .get('/api/graduation/plans')
    .set('Authorization', tokenFor(users.advisor1));
  const ids1 = advisor1View.body.data.plans.map((plan) => plan.id);
  assert.ok(ids1.includes(db.draft1));
  assert.ok(!ids1.includes(submitted2.body.data.plan.id), 'advisor only sees own plans');

  const coordinatorView = await request(app)
    .get('/api/graduation/plans')
    .set('Authorization', tokenFor(users.coordinator));
  const allIds = coordinatorView.body.data.plans.map((plan) => plan.id);
  assert.ok(allIds.includes(db.draft1) && allIds.includes(submitted2.body.data.plan.id));
  assert.ok(coordinatorView.body.data.plans.every((plan) => plan.status !== 'Draft'));

  // Filter by advisor.
  const byAdvisor = await request(app)
    .get('/api/graduation/plans')
    .query({ advisorId: String(users.advisor2._id) })
    .set('Authorization', tokenFor(users.coordinator));
  assert.equal(byAdvisor.body.data.plans.length, 1);
  assert.equal(byAdvisor.body.data.plans[0].advisor.id, String(users.advisor2._id));

  // Filter by status.
  const byStatus = await request(app)
    .get('/api/graduation/plans')
    .query({ status: 'Submitted' })
    .set('Authorization', tokenFor(users.coordinator));
  assert.ok(byStatus.body.data.plans.every((plan) => plan.status === 'Submitted'));

  // Draft is not a legal Coordinator status filter (Req 111 excludes drafts).
  const draftFilter = await request(app)
    .get('/api/graduation/plans')
    .query({ status: 'Draft' })
    .set('Authorization', tokenFor(users.coordinator));
  assert.equal(draftFilter.status, 400);

  // Filter by submission date.
  const today = new Date().toISOString().slice(0, 10);
  const byDate = await request(app)
    .get('/api/graduation/plans')
    .query({ submittedFrom: today, submittedTo: today })
    .set('Authorization', tokenFor(users.coordinator));
  assert.equal(byDate.status, 200);
  assert.equal(byDate.body.data.plans.length, 2);

  const byOldDate = await request(app)
    .get('/api/graduation/plans')
    .query({ submittedTo: '2020-01-01' })
    .set('Authorization', tokenFor(users.coordinator));
  assert.equal(byOldDate.body.data.plans.length, 0);

  // Detail visibility for the Coordinator includes term summaries (Req 110).
  const detail = await request(app)
    .get(`/api/graduation/plans/${db.draft1}`)
    .set('Authorization', tokenFor(users.coordinator));
  assert.equal(detail.status, 200);
  assert.equal(detail.body.data.plan.termSummaries.length, 3);
  assert.equal(detail.body.data.plan.student.id, String(db.profile1));

  // The submitting Advisor gained the Graduation Plan pending marker (Req 107 side).
  const profile = await mongoose.connection.db
    .collection('studentprofiles')
    .findOne({ _id: db.profile1 });
  assert.ok(profile.pendingRequestTypes.includes('Graduation Plan'));
});

// --- Authorization matrix ---
test('anonymous and students are rejected (Reqs 103-111 guards)', async () => {
  const anon = await request(app).get('/api/graduation/plans');
  assert.equal(anon.status, 401);

  const studentList = await request(app)
    .get('/api/graduation/plans')
    .set('Authorization', tokenFor(users.student1));
  assert.equal(studentList.status, 403);

  const normalCreate = await request(app)
    .post('/api/graduation/plans')
    .set('Authorization', tokenFor(users.normal))
    .send({ studentId: String(db.profile1) });
  assert.equal(normalCreate.status, 403);

  const coordinatorCreate = await request(app)
    .post('/api/graduation/plans')
    .set('Authorization', tokenFor(users.coordinator))
    .send({ studentId: String(db.profile1) });
  assert.equal(coordinatorCreate.status, 403);

  const remainingStudent = await request(app)
    .get(`/api/graduation/students/${db.profile1}/remaining`)
    .set('Authorization', tokenFor(users.student1));
  assert.equal(remainingStudent.status, 403);
});
