// Reqs 65-69: Coordinator views, searches, filters, inspects details, and approves/rejects
// mandatory-course removal requests.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import dns from 'node:dns';
import mongoose from 'mongoose';
import request from 'supertest';
import app from '../src/app.js';
import { env } from '../src/config/env.js';
import CourseOffering from '../src/models/CourseOffering.js';
import RemovalRequest from '../src/models/RemovalRequest.js';
import Schedule from '../src/models/Schedule.js';
import StudentProfile from '../src/models/StudentProfile.js';
import StudentSchedule from '../src/models/StudentSchedule.js';
import { getMandatoryCourseCandidates } from '../src/services/view_advisor_failed_unattended_courses_service.js';

const oid = () => new mongoose.Types.ObjectId();
const BASE = '/api/mandatory-removal-requests';
const COORD_ID = '64f000000000000000000001';
const as = (role) => (req) => req.set('x-role', role);

const termId = oid();
const advisors = {
  tariq: { _id: oid(), fullName: 'Dr. Tariq Mostafa', email: 'tariq.mostafa@guc.edu.eg', role: 'advisor' },
  nadia: { _id: oid(), fullName: 'Dr. Nadia Mansour', email: 'nadia.mansour@guc.edu.eg', role: 'advisor' },
};

const courses = {
  csen202: { _id: oid(), code: 'CSEN 202', codeKey: 'csen 202', name: 'Introduction to Computer Programming', creditHours: 6, courseType: 'Core' },
  math203: { _id: oid(), code: 'MATH 203', codeKey: 'math 203', name: 'Mathematics II', creditHours: 8, courseType: 'Core' },
  phys102: { _id: oid(), code: 'PHYS 102', codeKey: 'phys 102', name: 'Physics II', creditHours: 6, courseType: 'Core' },
};

const slotA = {
  _id: oid(),
  componentType: 'lecture',
  groupNumber: '1',
  day: 'Sunday',
  startTime: '08:30',
  endTime: '10:00',
  location: 'H1',
  capacity: 20,
  assignedStudentsCount: 1,
};

const offerings = {
  csen202: { _id: oid(), course: courses.csen202._id, term: termId, published: true, slots: [slotA] },
  math203: { _id: oid(), course: courses.math203._id, term: termId, published: true, slots: [] },
};

const students = {
  alpha: {
    userId: oid(),
    profileId: oid(),
    studentId: '58-10101',
    fullName: 'Youssef Karim',
    email: 'youssef.karim@student.guc.edu.eg',
    major: 'Computer Science',
    currentSemester: 5,
    gpa: 2.35,
    academicStanding: 'Good Standing',
  },
  beta: {
    userId: oid(),
    profileId: oid(),
    studentId: '58-20202',
    fullName: 'Salma Hassan',
    email: 'salma.hassan@student.guc.edu.eg',
    major: 'Media Engineering',
    currentSemester: 7,
    gpa: 3.1,
    academicStanding: 'Good Standing',
  },
};

const reqIds = {
  pendingAlphaCsen: oid(),
  pendingAlphaMath: oid(),
  approvedBetaPhys: oid(),
  rejectedBetaCsen: oid(),
};

const schedules = {
  alphaDraft: oid(),
  betaProcessed: oid(),
  alphaStudentCopy: oid(),
};

before(async () => {
  assert.ok(env.mongoDbName.startsWith('guc_test_'), 'refusing to run outside a guc_test_ database');
  if (env.mongoDnsServers.length > 0) dns.setServers(env.mongoDnsServers);
  await mongoose.connect(env.mongoUri, { dbName: env.mongoDbName, serverSelectionTimeoutMS: 15000 });
  await mongoose.connection.dropDatabase();
  await RemovalRequest.init();

  const db = mongoose.connection.db;
  await db.collection('academicterms').insertOne({
    _id: termId,
    academicYear: '2025/2026',
    season: 'Spring',
    status: 'Active',
  });
  await db.collection('users').insertMany([
    advisors.tariq,
    advisors.nadia,
    { _id: students.alpha.userId, fullName: students.alpha.fullName, email: students.alpha.email, role: 'advising-student' },
    { _id: students.beta.userId, fullName: students.beta.fullName, email: students.beta.email, role: 'advising-student' },
  ]);
  await db.collection('studentprofiles').insertMany([
    {
      _id: students.alpha.profileId,
      user: students.alpha.userId,
      studentId: students.alpha.studentId,
      studentType: 'Advising Student',
      major: students.alpha.major,
      currentSemester: students.alpha.currentSemester,
      gpa: students.alpha.gpa,
      academicStanding: students.alpha.academicStanding,
      approvedMandatoryCourseRemovals: [],
      pendingRequestTypes: ['Mandatory Course Removal'],
    },
    {
      _id: students.beta.profileId,
      user: students.beta.userId,
      studentId: students.beta.studentId,
      studentType: 'Advising Student',
      major: students.beta.major,
      currentSemester: students.beta.currentSemester,
      gpa: students.beta.gpa,
      academicStanding: students.beta.academicStanding,
      approvedMandatoryCourseRemovals: [courses.phys102._id],
      pendingRequestTypes: [],
    },
  ]);
  await db.collection('courses').insertMany(Object.values(courses));
  await db.collection('courseofferings').insertMany(Object.values(offerings));

  // Course records so Req 61 sees CSEN 202 and MATH 203 as failed/unattended mandatory courses for alpha
  await db.collection('courserecords').insertMany([
    {
      _id: oid(),
      student: students.alpha.profileId,
      course: courses.csen202._id,
      term: termId,
      attemptType: 'regular',
      gradePercentage: 32,
      mandatoryReasons: ['failed'],
    },
    {
      _id: oid(),
      student: students.alpha.profileId,
      course: courses.math203._id,
      term: termId,
      attemptType: 'regular',
      gradePercentage: null,
      mandatoryReasons: ['unattended'],
    },
    {
      _id: oid(),
      student: students.beta.profileId,
      course: courses.csen202._id,
      term: termId,
      attemptType: 'regular',
      gradePercentage: 28,
      mandatoryReasons: ['failed'],
    },
  ]);

  // Alpha has an unprocessed draft containing CSEN 202 (with slotA) and MATH 203 (total 14 hrs).
  // Beta has a processed schedule that must NOT be altered.
  await db.collection('schedules').insertMany([
    {
      _id: schedules.alphaDraft,
      student: students.alpha.profileId,
      term: termId,
      status: 'draft',
      mandatoryCourses: [courses.csen202._id, courses.math203._id],
      selectedCreditHours: 14,
      entries: [
        { _id: oid(), courseOffering: offerings.csen202._id, course: courses.csen202._id, isMandatory: true, assignedSlots: [slotA._id] },
        { _id: oid(), courseOffering: offerings.math203._id, course: courses.math203._id, isMandatory: true, assignedSlots: [] },
      ],
    },
    {
      _id: schedules.betaProcessed,
      student: students.beta.profileId,
      term: termId,
      status: 'processed',
      mandatoryCourses: [courses.csen202._id],
      selectedCreditHours: 6,
      entries: [
        { _id: oid(), courseOffering: offerings.csen202._id, course: courses.csen202._id, isMandatory: true, assignedSlots: [] },
      ],
    },
  ]);

  await db.collection('studentschedules').insertOne({
    _id: schedules.alphaStudentCopy,
    student: students.alpha.userId,
    studentProfile: students.alpha.profileId,
    termId,
    term: { academicYear: '2025/2026', season: 'Spring' },
    groupNumber: 'Advising',
    status: 'Draft',
    courses: [
      { courseCode: 'CSEN 202', courseName: courses.csen202.name, creditHours: 6, slots: [] },
      { courseCode: 'MATH 203', courseName: courses.math203.name, creditHours: 8, slots: [] },
    ],
  });

  await db.collection('removalrequests').insertMany([
    {
      _id: reqIds.pendingAlphaCsen,
      student: students.alpha.profileId,
      course: courses.csen202._id,
      advisor: advisors.tariq._id,
      category: 'makeup_eligibility',
      makeupType: 'first-makeup',
      reason: 'Student submitted approved first-makeup exam registration.',
      status: 'Pending',
      createdAt: new Date('2026-04-02T10:00:00.000Z'),
      updatedAt: new Date('2026-04-02T10:00:00.000Z'),
    },
    {
      _id: reqIds.pendingAlphaMath,
      student: students.alpha.profileId,
      course: courses.math203._id,
      advisor: advisors.tariq._id,
      category: 'deferral',
      reason: 'Deferral due to overlapping lab schedule.',
      status: 'Pending',
      createdAt: new Date('2026-04-05T14:00:00.000Z'),
      updatedAt: new Date('2026-04-05T14:00:00.000Z'),
    },
    {
      _id: reqIds.approvedBetaPhys,
      student: students.beta.profileId,
      course: courses.phys102._id,
      advisor: advisors.nadia._id,
      category: 'deferral',
      reason: 'Completed over 157 credit hours.',
      status: 'Approved',
      responseNote: 'Verified > 157 completed hours.',
      reviewedAt: new Date('2026-03-21T09:00:00.000Z'),
      createdAt: new Date('2026-03-20T09:00:00.000Z'),
      updatedAt: new Date('2026-03-21T09:00:00.000Z'),
    },
    {
      _id: reqIds.rejectedBetaCsen,
      student: students.beta.profileId,
      course: courses.csen202._id,
      advisor: advisors.nadia._id,
      category: 'makeup_eligibility',
      makeupType: 'second-makeup',
      reason: 'Second makeup request.',
      status: 'Rejected',
      responseNote: 'Eligibility form incomplete.',
      reviewedAt: new Date('2026-03-11T11:30:00.000Z'),
      createdAt: new Date('2026-03-10T11:30:00.000Z'),
      updatedAt: new Date('2026-03-11T11:30:00.000Z'),
    },
  ]);
});

after(async () => {
  if (env.mongoDbName.startsWith('guc_test_')) await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

test('Req 65: Coordinator lists all mandatory-course removal requests with full fields', async () => {
  const res = await as('coordinator')(request(app).get(BASE));
  assert.equal(res.status, 200, res.text);
  assert.equal(res.body.data.total, 4);
  assert.equal(res.body.data.requests.length, 4);
  const first = res.body.data.requests[0];
  assert.equal(first.id, String(reqIds.pendingAlphaMath)); // newest first
  assert.equal(first.student.studentId, students.alpha.studentId);
  assert.equal(first.course.code, 'MATH 203');
  assert.equal(first.advisor.fullName, 'Dr. Tariq Mostafa');
  assert.ok(res.body.data.filterOptions.advisors.length >= 2);
});

test('Req 66: Search removal requests by student ID, course code, advisor full name, or advisor GUC email', async () => {
  const byStudent = await as('coordinator')(request(app).get(BASE).query({ search: '58-20202' }));
  assert.equal(byStudent.status, 200);
  assert.equal(byStudent.body.data.requests.length, 2);
  assert.ok(byStudent.body.data.requests.every((r) => r.student.studentId === '58-20202'));

  const byCourse = await as('coordinator')(request(app).get(BASE).query({ search: 'math 203' }));
  assert.equal(byCourse.status, 200);
  assert.deepEqual(byCourse.body.data.requests.map((r) => r.id), [String(reqIds.pendingAlphaMath)]);

  const byAdvisorName = await as('coordinator')(request(app).get(BASE).query({ search: 'Nadia Mansour' }));
  assert.equal(byAdvisorName.status, 200);
  assert.equal(byAdvisorName.body.data.requests.length, 2);
  assert.ok(byAdvisorName.body.data.requests.every((r) => r.advisor.id === String(advisors.nadia._id)));

  const byAdvisorEmail = await as('coordinator')(request(app).get(BASE).query({ search: 'TARIQ.MOSTAFA@GUC.EDU.EG' }));
  assert.equal(byAdvisorEmail.status, 200);
  assert.equal(byAdvisorEmail.body.data.requests.length, 2);
  assert.ok(byAdvisorEmail.body.data.requests.every((r) => r.advisor.id === String(advisors.tariq._id)));
});

test('Req 67: Filter by requesting advisor, status, and submission date / range', async () => {
  const byStatus = await as('coordinator')(request(app).get(BASE).query({ status: 'Approved' }));
  assert.equal(byStatus.status, 200);
  assert.deepEqual(byStatus.body.data.requests.map((r) => r.id), [String(reqIds.approvedBetaPhys)]);

  const byAdvisor = await as('coordinator')(request(app).get(BASE).query({ advisorId: String(advisors.tariq._id) }));
  assert.equal(byAdvisor.status, 200);
  assert.equal(byAdvisor.body.data.requests.length, 2);

  const bySingleDate = await as('coordinator')(request(app).get(BASE).query({ date: '2026-04-02' }));
  assert.equal(bySingleDate.status, 200);
  assert.deepEqual(bySingleDate.body.data.requests.map((r) => r.id), [String(reqIds.pendingAlphaCsen)]);

  const byRange = await as('coordinator')(request(app).get(BASE).query({ startDate: '2026-03-19', endDate: '2026-04-03' }));
  assert.equal(byRange.status, 200);
  assert.equal(byRange.body.data.requests.length, 2);

  // Validation errors on bad filters
  assert.equal((await as('coordinator')(request(app).get(BASE).query({ status: 'Unknown' }))).status, 400);
  assert.equal((await as('coordinator')(request(app).get(BASE).query({ advisorId: 'bad-id' }))).status, 400);
  assert.equal((await as('coordinator')(request(app).get(BASE).query({ startDate: '2026-05-01', endDate: '2026-04-01' }))).status, 400);
});

test('Req 68: View full details of a selected removal request', async () => {
  const res = await as('coordinator')(request(app).get(`${BASE}/${reqIds.rejectedBetaCsen}`));
  assert.equal(res.status, 200, res.text);
  const item = res.body.data.request;
  assert.equal(item.id, String(reqIds.rejectedBetaCsen));
  assert.equal(item.student.fullName, students.beta.fullName);
  assert.equal(item.student.studentId, students.beta.studentId);
  assert.equal(item.course.code, 'CSEN 202');
  assert.equal(item.advisor.email, advisors.nadia.email);
  assert.equal(item.status, 'Rejected');
  assert.equal(item.responseNote, 'Eligibility form incomplete.');
  assert.ok(item.submissionDate);

  assert.equal((await as('coordinator')(request(app).get(`${BASE}/invalid-id`))).status, 400);
  assert.equal((await as('coordinator')(request(app).get(`${BASE}/${oid()}`))).status, 404);
});

test('Req 69: Approval removes course from mandatory candidates, removes from unprocessed draft, updates hours & frees slot seats', async () => {
  // Confirm CSEN 202 is initially in alpha mandatory candidates & draft schedule
  const beforeCandidates = await getMandatoryCourseCandidates(String(students.alpha.profileId));
  assert.ok(beforeCandidates.mandatoryCourseCandidates.some((c) => c.code === 'CSEN 202'));

  const res = await as('coordinator')(request(app).post(`${BASE}/${reqIds.pendingAlphaCsen}/approve`))
    .send({ responseNote: 'Approved first makeup exam documentation.' });
  assert.equal(res.status, 200, res.text);
  assert.equal(res.body.data.request.status, 'Approved');
  assert.equal(res.body.data.request.responseNote, 'Approved first makeup exam documentation.');
  assert.equal(res.body.data.draftSchedulesUpdated, 1);

  const saved = await RemovalRequest.findById(reqIds.pendingAlphaCsen).lean();
  assert.equal(saved.status, 'Approved');
  assert.equal(saved.responseNote, 'Approved first makeup exam documentation.');
  assert.equal(String(saved.reviewedBy), COORD_ID);
  assert.ok(saved.reviewedAt instanceof Date);

  // Course is removed from mandatory candidates
  const profile = await StudentProfile.findById(students.alpha.profileId).lean();
  assert.ok(profile.approvedMandatoryCourseRemovals.map(String).includes(String(courses.csen202._id)));
  const afterCandidates = await getMandatoryCourseCandidates(String(students.alpha.profileId));
  assert.equal(afterCandidates.mandatoryCourseCandidates.some((c) => c.code === 'CSEN 202'), false);
  // Second pending request still exists, so pendingRequestTypes retains tag
  assert.ok(profile.pendingRequestTypes.includes('Mandatory Course Removal'));

  // Automatically removed from alpha's unprocessed draft schedule, selectedCreditHours recalculated (14 - 6 = 8)
  const draft = await Schedule.findById(schedules.alphaDraft).lean();
  assert.equal(draft.entries.length, 1);
  assert.equal(String(draft.entries[0].course), String(courses.math203._id));
  assert.deepEqual(draft.mandatoryCourses.map(String), [String(courses.math203._id)]);
  assert.equal(draft.selectedCreditHours, 8);

  // Assigned slot seat on CSEN 202 offering was released (1 -> 0)
  const csenOffering = await CourseOffering.findById(offerings.csen202._id).lean();
  assert.equal(csenOffering.slots[0].assignedStudentsCount, 0);

  // Unprocessed StudentSchedule copy also updated
  const studentCopy = await StudentSchedule.findById(schedules.alphaStudentCopy).lean();
  assert.deepEqual(studentCopy.courses.map((c) => c.courseCode), ['MATH 203']);

  // Processed schedule remains untouched
  const betaSchedule = await Schedule.findById(schedules.betaProcessed).lean();
  assert.equal(betaSchedule.selectedCreditHours, 6);
});

test('Req 69: Rejection leaves course mandatory, preserves draft schedule, records note & timestamp', async () => {
  const res = await as('coordinator')(request(app).post(`${BASE}/${reqIds.pendingAlphaMath}/reject`))
    .send({ responseNote: 'Insufficient deferral justification provided.' });
  assert.equal(res.status, 200, res.text);
  assert.equal(res.body.data.request.status, 'Rejected');
  assert.equal(res.body.data.request.responseNote, 'Insufficient deferral justification provided.');
  assert.ok(res.body.data.request.reviewedAt);

  // MATH 203 remains in mandatory candidates and in draft schedule
  const candidates = await getMandatoryCourseCandidates(String(students.alpha.profileId));
  assert.ok(candidates.mandatoryCourseCandidates.some((c) => c.code === 'MATH 203'));
  const draft = await Schedule.findById(schedules.alphaDraft).lean();
  assert.deepEqual(draft.mandatoryCourses.map(String), [String(courses.math203._id)]);
  assert.equal(draft.selectedCreditHours, 8);

  // No pending requests remain for alpha -> pendingRequestTypes cleaned up
  const profile = await StudentProfile.findById(students.alpha.profileId).lean();
  assert.equal(profile.pendingRequestTypes.includes('Mandatory Course Removal'), false);
});

test('Req 65-69: Validation, duplicate-decision conflicts, and Coordinator RBAC guards', async () => {
  // Missing / blank / oversized response note -> 400
  assert.equal((await as('coordinator')(request(app).post(`${BASE}/${reqIds.pendingAlphaMath}/approve`)).send({})).status, 400);
  assert.equal((await as('coordinator')(request(app).post(`${BASE}/${reqIds.pendingAlphaMath}/reject`)).send({ responseNote: '   ' })).status, 400);
  assert.equal((await as('coordinator')(request(app).post(`${BASE}/${reqIds.pendingAlphaMath}/approve`)).send({ responseNote: 'a'.repeat(1001) })).status, 400);

  // Re-reviewing already decided requests -> 409
  assert.equal(
    (await as('coordinator')(request(app).post(`${BASE}/${reqIds.pendingAlphaCsen}/reject`)).send({ responseNote: 'Too late' })).status,
    409,
  );
  assert.equal(
    (await as('coordinator')(request(app).post(`${BASE}/${reqIds.pendingAlphaMath}/approve`)).send({ responseNote: 'Retry' })).status,
    409,
  );

  // RBAC: only Coordinator may access these endpoints
  assert.equal((await request(app).get(BASE)).status, 401);
  for (const role of ['advisor', 'normal-student', 'advising-student', 'administrator']) {
    assert.equal((await as(role)(request(app).get(BASE))).status, 403, role);
    assert.equal((await as(role)(request(app).get(`${BASE}/${reqIds.pendingAlphaCsen}`))).status, 403, role);
    assert.equal((await as(role)(request(app).post(`${BASE}/${reqIds.pendingAlphaCsen}/approve`)).send({ responseNote: 'no' })).status, 403, role);
    assert.equal((await as(role)(request(app).post(`${BASE}/${reqIds.pendingAlphaCsen}/reject`)).send({ responseNote: 'no' })).status, 403, role);
  }
});

