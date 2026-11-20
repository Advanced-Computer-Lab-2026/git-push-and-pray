// Req 83: Advisor requests extra credit hours for an advising student.
// Tests role restrictions, probation rules, standard allowances, graduating vs non-graduating limits,
// itemized pricing (repeated: EGP 1000/hr, new: EGP 800/hr), and 34-hour hard cap.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import dns from 'node:dns';
import mongoose from 'mongoose';
import request from 'supertest';
import app from '../src/app.js';
import { env } from '../src/config/env.js';
import ExtraHoursRequest from '../src/models/ExtraHoursRequest.js';
import StudentProfile from '../src/models/StudentProfile.js';
import {
  calculateExtraHoursLimits,
  getStandardAllowanceForSemester,
  isProbationStudent,
} from '../src/utils/creditHours.js';

const oid = () => new mongoose.Types.ObjectId();
const as = (role) => (req) => req.set('x-role', role);

const advisorId = new mongoose.Types.ObjectId('64f000000000000000000001');
const termId = oid();

const courses = {
  csen401: { _id: oid(), code: 'CSEN 401', codeKey: 'csen 401', name: 'Software Engineering', creditHours: 6 },
  math201: { _id: oid(), code: 'MATH 201', codeKey: 'math 201', name: 'Linear Algebra', creditHours: 4 },
  de404: { _id: oid(), code: 'DE 404', codeKey: 'de 404', name: 'German IV', creditHours: 2 },
  huma101: { _id: oid(), code: 'HUMA 101', codeKey: 'huma 101', name: 'Introduction to Philosophy', creditHours: 2 },
};

const students = {
  // Non-graduating student (sem 5 -> allowance 30, max extra: 3)
  nonGrad: {
    userId: oid(),
    profileId: oid(),
    studentId: '60-10001',
    fullName: 'Kareem Tarek',
    email: 'kareem.tarek@student.guc.edu.eg',
    currentSemester: 5,
    gpa: 2.3,
    academicStanding: 'Good Standing',
  },
  // Graduating student (sem 8 -> allowance 24, max extra: 10)
  graduating: {
    userId: oid(),
    profileId: oid(),
    studentId: '60-10002',
    fullName: 'Nouran Mostafa',
    email: 'nouran.mostafa@student.guc.edu.eg',
    currentSemester: 8,
    gpa: 2.1,
    academicStanding: 'Good Standing',
    graduatingWithinYear: true,
  },
  // Probation by Standing
  probationStanding: {
    userId: oid(),
    profileId: oid(),
    studentId: '60-10003',
    fullName: 'Ahmed Fathi',
    email: 'ahmed.fathi@student.guc.edu.eg',
    currentSemester: 6,
    gpa: 3.2,
    academicStanding: 'Probation',
  },
  // Probation by GPA >= 3.70
  probationGpa: {
    userId: oid(),
    profileId: oid(),
    studentId: '60-10004',
    fullName: 'Hassan Mahmoud',
    email: 'hassan.mahmoud@student.guc.edu.eg',
    currentSemester: 7,
    gpa: 3.85,
    academicStanding: 'Good Standing', // Standing label is good, but GPA >= 3.70 means probation on GUC scale
  },
  // Semester 4 student (allowance 34 -> 0 extra hours possible)
  sem4Student: {
    userId: oid(),
    profileId: oid(),
    studentId: '60-10005',
    fullName: 'Laila Youssef',
    email: 'laila.youssef@student.guc.edu.eg',
    currentSemester: 4,
    gpa: 1.8,
    academicStanding: 'Good Standing',
  },
};

before(async () => {
  assert.ok(env.mongoDbName.startsWith('guc_test_'), 'refusing to run outside a guc_test_ database');
  if (env.mongoDnsServers.length > 0) dns.setServers(env.mongoDnsServers);
  await mongoose.connect(env.mongoUri, { dbName: env.mongoDbName, serverSelectionTimeoutMS: 15000 });
  await mongoose.connection.dropDatabase();
  await ExtraHoursRequest.init();

  const db = mongoose.connection.db;

  await db.collection('academicterms').insertOne({
    _id: termId,
    academicYear: '2026/2027',
    season: 'Spring',
    status: 'Active',
  });

  await db.collection('users').insertMany([
    { _id: advisorId, fullName: 'Dr. Advisor', email: 'advisor@guc.edu.eg', role: 'advisor' },
    ...Object.values(students).map((s) => ({
      _id: s.userId,
      fullName: s.fullName,
      email: s.email,
      role: 'advising-student',
    })),
  ]);

  await db.collection('studentprofiles').insertMany(
    Object.values(students).map((s) => ({
      _id: s.profileId,
      user: s.userId,
      studentId: s.studentId,
      studentType: 'Advising Student',
      major: 'CS',
      currentSemester: s.currentSemester,
      gpa: s.gpa,
      academicStanding: s.academicStanding,
      advisor: advisorId,
      graduatingWithinYear: Boolean(s.graduatingWithinYear),
      pendingRequestTypes: [],
    })),
  );

  await db.collection('courses').insertMany(Object.values(courses));

  // Seed course records so CSEN 401 is recorded as a failed course for nonGrad (repeated course)
  await db.collection('courserecords').insertOne({
    _id: oid(),
    student: students.nonGrad.profileId,
    course: courses.csen401._id,
    term: termId,
    attemptType: 'regular',
    gradePercentage: 35,
    mandatoryReasons: ['failed'],
  });
});

after(async () => {
  if (env.mongoDbName.startsWith('guc_test_')) await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

test('Unit: getStandardAllowanceForSemester respects semester milestones', () => {
  assert.equal(getStandardAllowanceForSemester(1), 34);
  assert.equal(getStandardAllowanceForSemester(3), 34);
  assert.equal(getStandardAllowanceForSemester(4), 34);
  assert.equal(getStandardAllowanceForSemester(5), 30);
  assert.equal(getStandardAllowanceForSemester(6), 30);
  assert.equal(getStandardAllowanceForSemester(7), 28);
  assert.equal(getStandardAllowanceForSemester(8), 24);
  assert.equal(getStandardAllowanceForSemester(10), 24);
});

test('Unit: isProbationStudent flags both academicStanding Probation and GPA >= 3.70', () => {
  assert.equal(isProbationStudent({ academicStanding: 'Probation', gpa: 2.1 }), true);
  assert.equal(isProbationStudent({ academicStanding: 'Probation', gpa: 3.8 }), true);
  assert.equal(isProbationStudent({ academicStanding: 'Good Standing', gpa: 3.70 }), true);
  assert.equal(isProbationStudent({ academicStanding: 'Good Standing', gpa: 3.9 }), true);
  assert.equal(isProbationStudent({ academicStanding: 'Good Standing', gpa: 2.5 }), false);
});

test('Unit: calculateExtraHoursLimits computes non-graduating (+3 max) vs graduating (up to 34 max)', () => {
  // Non-graduating in semester 5 (standard 30): max extra = 3, max total = 33
  const nonGrad = calculateExtraHoursLimits({ currentSemester: 5 }, { isGraduatingWithinOneYear: false });
  assert.equal(nonGrad.standardAllowance, 30);
  assert.equal(nonGrad.maxAllowedExtraHours, 3);
  assert.equal(nonGrad.maxTotalHours, 33);
  assert.equal(nonGrad.canRequestExtraHours, true);

  // Graduating in semester 8 (standard 24): max extra = 10, max total = 34
  const grad = calculateExtraHoursLimits({ currentSemester: 8 }, { isGraduatingWithinOneYear: true });
  assert.equal(grad.standardAllowance, 24);
  assert.equal(grad.maxAllowedExtraHours, 10);
  assert.equal(grad.maxTotalHours, 34);
  assert.equal(grad.canRequestExtraHours, true);

  // Probation student: max extra = 0, canRequestExtraHours = false
  const prob = calculateExtraHoursLimits({ currentSemester: 6, academicStanding: 'Probation' });
  assert.equal(prob.maxAllowedExtraHours, 0);
  assert.equal(prob.canRequestExtraHours, false);
  assert.match(prob.blockReason, /Probation students.*cannot receive extra credit hours/i);

  // Semester 4 (standard 34): 0 extra hours possible because 34-hour hard cap is already reached
  const sem4 = calculateExtraHoursLimits({ currentSemester: 4 });
  assert.equal(sem4.maxAllowedExtraHours, 0);
  assert.equal(sem4.canRequestExtraHours, false);
});

test('Req 83: GET /eligibility/:studentId returns student allowances, limits, and candidate courses', async () => {
  const res = await as('advisor')(
    request(app).get(`/api/extra-hours-requests/students/${students.nonGrad.studentId}/eligibility`),
  );
  assert.equal(res.status, 200, res.text);
  assert.equal(res.body.data.student.studentId, students.nonGrad.studentId);
  assert.equal(res.body.data.limits.standardAllowance, 30);
  assert.equal(res.body.data.limits.maxAllowedExtraHours, 3);
  assert.equal(res.body.data.limits.canRequestExtraHours, true);
  assert.equal(res.body.data.pricing.repeatedRatePerHour, 1000);
  assert.equal(res.body.data.pricing.newRatePerHour, 800);
  assert.ok(res.body.data.candidateCourses.some((c) => c.code === 'CSEN 401' && c.isRepeated));
});

test('Req 83: Advisor successfully requests extra hours for non-graduating student with itemized pricing (repeated: EGP 1000/hr, new: EGP 800/hr)', async () => {
  const payload = {
    studentId: students.nonGrad.studentId,
    isGraduatingWithinOneYear: false,
    courses: [
      {
        course: String(courses.csen401._id),
        courseCode: 'CSEN 401',
        courseTitle: 'Software Engineering',
        creditHours: 2, // repeated course from courserecord -> 2 * 1000 = 2000
      },
      {
        courseCode: 'DE 404',
        courseTitle: 'German IV',
        creditHours: 1,
        isRepeated: false, // new course -> 1 * 800 = 800
      },
    ],
    advisorNote: 'Academic advising catch-up plan.',
  };

  const res = await as('advisor')(request(app).post('/api/extra-hours-requests')).send(payload);
  assert.equal(res.status, 201, res.text);

  const reqDoc = res.body.data.request;
  assert.equal(reqDoc.totalRequestedHours, 3);
  assert.equal(reqDoc.totalHours, 3);
  assert.equal(reqDoc.totalCost, 2800); // 2000 + 800
  assert.equal(reqDoc.currency, 'EGP');
  assert.equal(reqDoc.coordinatorDecision, 'Pending');
  assert.equal(reqDoc.responseNote, null);
  assert.equal(reqDoc.settlementOption, 'None');
  assert.equal(reqDoc.settlementStatus, 'NotApplicable');
  assert.equal(reqDoc.status, 'Pending Approval');
  assert.ok(reqDoc.submissionDate);

  // Check itemized courses
  assert.equal(reqDoc.requestedCourses.length, 2);
  const repeatedItem = reqDoc.requestedCourses.find((c) => c.courseCode === 'CSEN 401');
  assert.equal(repeatedItem.isRepeated, true);
  assert.equal(repeatedItem.pricePerHour, 1000);
  assert.equal(repeatedItem.subtotal, 2000);

  const newItem = reqDoc.requestedCourses.find((c) => c.courseCode === 'DE 404');
  assert.equal(newItem.isRepeated, false);
  assert.equal(newItem.pricePerHour, 800);
  assert.equal(newItem.subtotal, 800);

  // Check eligibilitySnapshot
  assert.ok(reqDoc.eligibilitySnapshot);
  assert.equal(reqDoc.eligibilitySnapshot.standardAllowance, 30);
  assert.equal(reqDoc.eligibilitySnapshot.isGraduatingWithinOneYear, false);
  assert.equal(reqDoc.eligibilitySnapshot.maxAllowedExtraHours, 3);
  assert.equal(reqDoc.eligibilitySnapshot.resultingTotalHours, 33);

  // Check StudentProfile pendingRequestTypes updated
  const updatedProfile = await StudentProfile.findById(students.nonGrad.profileId).lean();
  assert.ok(updatedProfile.pendingRequestTypes.includes('Extra Hours'));

  // Duplicate active request is rejected with 409
  const dup = await as('advisor')(request(app).post('/api/extra-hours-requests')).send(payload);
  assert.equal(dup.status, 409);
  assert.match(dup.body.message, /already has an active extra-hours request/i);
});

test('Req 83: Graduating student can request up to the 34-hour maximum (e.g. 10 hours above 24-hour allowance)', async () => {
  const payload = {
    studentId: students.graduating.studentId,
    isGraduatingWithinOneYear: true,
    courses: [
      {
        courseCode: 'CSEN 401',
        courseTitle: 'Software Engineering',
        creditHours: 6,
        isRepeated: false,
      },
      {
        courseCode: 'MATH 201',
        courseTitle: 'Linear Algebra',
        creditHours: 4,
        isRepeated: false,
      },
    ],
    advisorNote: 'Final year graduation requirement.',
  };

  const res = await as('advisor')(
    request(app).post(`/api/extra-hours-requests/students/${students.graduating.studentId}`),
  ).send(payload);
  assert.equal(res.status, 201, res.text);

  const reqDoc = res.body.data.request;
  assert.equal(reqDoc.totalRequestedHours, 10);
  assert.equal(reqDoc.totalCost, 8000); // 10 * 800 = 8000
  assert.equal(reqDoc.eligibilitySnapshot.standardAllowance, 24);
  assert.equal(reqDoc.eligibilitySnapshot.resultingTotalHours, 34);
  assert.equal(reqDoc.isGraduatingWithinOneYear, true);
});

test('Req 83: Rejection edge case — probation student by standing cannot receive extra hours', async () => {
  const payload = {
    studentId: students.probationStanding.studentId,
    courses: [{ courseCode: 'HUMA 101', courseTitle: 'Philosophy', creditHours: 2 }],
  };

  const res = await as('advisor')(request(app).post('/api/extra-hours-requests')).send(payload);
  assert.equal(res.status, 422, res.text);
  assert.match(res.body.message, /Probation students.*cannot receive extra credit hours/i);
});

test('Req 83: Rejection edge case — probation student by GPA >= 3.70 cannot receive extra hours', async () => {
  const payload = {
    studentId: students.probationGpa.studentId,
    courses: [{ courseCode: 'HUMA 101', courseTitle: 'Philosophy', creditHours: 2 }],
  };

  const res = await as('advisor')(request(app).post('/api/extra-hours-requests')).send(payload);
  assert.equal(res.status, 422, res.text);
  assert.match(res.body.message, /Probation students.*cannot receive extra credit hours/i);
});

test('Req 83: Rejection edge case — non-graduating student requesting more than 3 extra hours is blocked', async () => {
  // Create another non-graduating student
  const studentUser = oid();
  const studentProfile = oid();
  await mongoose.connection.db.collection('users').insertOne({
    _id: studentUser,
    fullName: 'Omar Samy',
    email: 'omar.samy@student.guc.edu.eg',
    role: 'advising-student',
  });
  await mongoose.connection.db.collection('studentprofiles').insertOne({
    _id: studentProfile,
    user: studentUser,
    studentId: '60-10006',
    studentType: 'Advising Student',
    currentSemester: 5,
    gpa: 2.5,
    academicStanding: 'Good Standing',
    advisor: advisorId,
  });

  const payload = {
    studentId: '60-10006',
    isGraduatingWithinOneYear: false,
    courses: [
      { courseCode: 'MATH 201', creditHours: 4, isRepeated: false }, // 4 > 3
    ],
  };

  const res = await as('advisor')(request(app).post('/api/extra-hours-requests')).send(payload);
  assert.equal(res.status, 422, res.text);
  assert.match(res.body.message, /may request at most 3 extra credit hours/i);
});

test('Req 83: Rejection edge case — exceeding 34 total credit hours is blocked', async () => {
  const payload = {
    studentId: students.sem4Student.studentId, // standard 34
    isGraduatingWithinOneYear: true,
    courses: [{ courseCode: 'DE 404', creditHours: 1, isRepeated: false }], // 34 + 1 = 35 > 34
  };

  const res = await as('advisor')(request(app).post('/api/extra-hours-requests')).send(payload);
  assert.equal(res.status, 422, res.text);
  assert.match(res.body.message, /cannot exceed the 34-hour hard cap/i);
});

test('Req 83: Role restriction — only authenticated Advisor may request (401 unauthenticated, 403 non-advisor)', async () => {
  const payload = {
    studentId: students.nonGrad.studentId,
    courses: [{ courseCode: 'DE 404', creditHours: 1, isRepeated: false }],
  };

  // 401 Unauthenticated
  const unauth = await request(app).post('/api/extra-hours-requests').send(payload);
  assert.equal(unauth.status, 401);

  // 403 Forbidden for non-advisor roles
  for (const role of ['advising-student', 'normal-student', 'coordinator', 'administrator']) {
    const res = await as(role)(request(app).post('/api/extra-hours-requests')).send(payload);
    assert.equal(res.status, 403, `role ${role} should be forbidden`);
  }
});

