// Feature 2 demo data: one advising student for the "Ask the Advisor" chatbot and GPA planner.
// GPA 2.9, about 100 completed hours (curriculum semesters 1-3 plus CSEN 502), and five current
// courses with different credit hours, including CSEN 1003 Compiler.
// Idempotent (safe to re-run): everything is upserted by its natural key and nothing is deleted.
// Needs the curriculum courses and an Active (or Upcoming) term, e.g. from `npm run seed`.
//
//   npm run seed:chatbot --workspace=@guc-schedule/server
//   (or: node server/scripts/seedChatbotDemo.mjs)
import dns from 'node:dns';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { env } from '../src/config/env.js';
import AcademicTerm from '../src/models/AcademicTerm.js';
import Course from '../src/models/Course.js';
import Enrollment from '../src/models/Enrollment.js';
import StudentProfile, { syncStudentSearchProfiles } from '../src/models/StudentProfile.js';
import User from '../src/models/User.js';

export const CHATBOT_DEMO_STUDENT = Object.freeze({
  email: 'demo.seed.chatbot@student.guc.edu.eg',
  fullName: 'Mariam Adel',
  studentId: '55-77001',
  major: 'CS',
  currentSemester: 5,
  gpa: 2.9,
});
const PASSWORD = process.env.SEED_DEFAULT_PASSWORD || 'Password123!';
const ADVISOR_EMAIL = 'demo.seed.advisor1@guc.edu.eg';
const EXTRA_COMPLETED = ['CSEN 502']; // Theory of Computation, the prerequisite of Compiler
const CURRENT_CODES = ['CSEN 1003', 'CSEN 501', 'CSEN 503', 'DMET 501', 'CPS 402'];
const GRADES = ['B-', 'C+', 'B', 'C', 'B-', 'C+', 'A-', 'C'];
const LAST_COMPLETED_YEAR = 2025;

const counts = { termsCreated: 0, enrollmentsCreated: 0, enrollmentsUpdated: 0 };
const yearLabel = (start) => `${start}/${start + 1}`;
const inCohort = (course, major, semester) =>
  (course.recommendedSemester === semester && [major, 'All'].includes(course.major)) ||
  (course.additionalCohorts || []).some((cohort) => cohort.major === major && cohort.semester === semester);

async function ensureTerm(academicYear, season) {
  const result = await AcademicTerm.updateOne(
    { academicYear, season },
    { $setOnInsert: { academicYear, season, status: 'Completed' } },
    { upsert: true },
  );
  counts.termsCreated += result.upsertedCount;
  return AcademicTerm.findOne({ academicYear, season });
}

async function upsertEnrollment(student, course, term, status, grade) {
  const result = await Enrollment.updateOne(
    { student, course: course._id, term: term._id },
    { $set: { status, grade }, $setOnInsert: { groupNumber: 1 } },
    { upsert: true, runValidators: true },
  );
  if (result.upsertedCount) counts.enrollmentsCreated += 1;
  else counts.enrollmentsUpdated += 1;
}

if (env.mongoDnsServers.length) dns.setServers(env.mongoDnsServers);
await mongoose.connect(env.mongoUri, { dbName: env.mongoDbName, serverSelectionTimeoutMS: 15000 });

try {
  const currentTerm =
    (await AcademicTerm.findOne({ status: 'Active' }).sort({ 'dates.termStart': 1 })) ||
    (await AcademicTerm.findOne({ status: 'Upcoming' }).sort({ 'dates.termStart': 1 }));
  if (!currentTerm) throw new Error('No Active or Upcoming academic term found. Run the main seed first.');

  const courses = await Course.find({}).lean();
  const byCode = new Map(courses.map((course) => [course.code, course]));
  const missing = [...EXTRA_COMPLETED, ...CURRENT_CODES].filter((code) => !byCode.has(code));
  if (missing.length) throw new Error(`Curriculum courses missing: ${missing.join(', ')}. Seed the curriculum first.`);

  const demo = CHATBOT_DEMO_STUDENT;
  await User.updateOne(
    { email: demo.email },
    {
      $set: { fullName: demo.fullName, role: 'advising-student', accountStatus: 'active' },
      $setOnInsert: { email: demo.email, passwordHash: await bcrypt.hash(PASSWORD, 10) },
    },
    { upsert: true },
  );
  const user = await User.findOne({ email: demo.email });
  const advisor = await User.findOne({ email: ADVISOR_EMAIL, role: 'advisor' }).select('_id').lean();

  await StudentProfile.updateOne(
    { user: user._id },
    {
      $set: {
        studentType: 'Advising',
        major: demo.major,
        faculty: 'MET',
        currentSemester: demo.currentSemester,
        gpa: demo.gpa,
        academicStanding: 'Good Standing',
        ...(advisor ? { advisor: advisor._id } : {}),
      },
      $setOnInsert: { studentId: demo.studentId },
    },
    { upsert: true, runValidators: true },
  );
  const profile = await StudentProfile.findOne({ user: user._id });

  // Completed: curriculum semesters 1-3 of the major, plus the Compiler prerequisite.
  let completedHours = 0;
  for (let semester = 1; semester <= 3; semester += 1) {
    const term = await ensureTerm(yearLabel(LAST_COMPLETED_YEAR - 1 + Math.floor((semester - 1) / 2)), semester % 2 === 1 ? 'Winter' : 'Spring');
    const semesterCourses = courses.filter((course) => inCohort(course, demo.major, semester));
    for (const [index, course] of semesterCourses.entries()) {
      await upsertEnrollment(user._id, course, term, 'completed', GRADES[(semester + index) % GRADES.length]);
      completedHours += Number(course.creditHours) || 0;
    }
  }
  const lastTerm = await ensureTerm(yearLabel(LAST_COMPLETED_YEAR), 'Spring');
  for (const code of EXTRA_COMPLETED) {
    await upsertEnrollment(user._id, byCode.get(code), lastTerm, 'completed', 'C+');
    completedHours += Number(byCode.get(code).creditHours) || 0;
  }

  // Current term: five registered courses with different credit hours, including Compiler.
  for (const code of CURRENT_CODES) {
    await upsertEnrollment(user._id, byCode.get(code), currentTerm, 'registered', '');
  }
  await syncStudentSearchProfiles([profile.toObject()]);

  const currentHours = CURRENT_CODES.reduce((sum, code) => sum + (Number(byCode.get(code).creditHours) || 0), 0);
  console.log(
    `${demo.email} (${profile.studentId}): GPA ${demo.gpa}, ${completedHours} completed hours, ` +
      `${CURRENT_CODES.length} current courses (${currentHours} h) in ${currentTerm.season} ${currentTerm.academicYear}. ` +
      `Password: ${process.env.SEED_DEFAULT_PASSWORD ? '(SEED_DEFAULT_PASSWORD)' : PASSWORD}`,
  );
  console.log(JSON.stringify(counts));
} finally {
  await mongoose.disconnect();
}
