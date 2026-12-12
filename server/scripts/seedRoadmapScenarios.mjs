/* global console */
// Feature 5 (Degree Roadmap Visualizer) demo seed.
// Idempotent (safe to re-run): upserts enrollments, terms, and course records
// for three advising students at distinct progress levels without deleting existing data:
//  1) omar.khaled@student.guc.edu.eg (55-10003, CS sem 3): passed sem 1-2, failed CSEN 301 (Data Structures) blocking downstream courses
//  2) mariam.sherif@student.guc.edu.eg (52-10006, CS sem 7): passed sem 1-6, registered in sem 7
//  3) youssef.ali@student.guc.edu.eg (49-10005, DMET sem 8): passed sem 1-7 DMET, registered in sem 8
//
//   npm run seed:roadmap --workspace=@guc-schedule/server
import dns from 'node:dns';
import mongoose from 'mongoose';
import { env } from '../src/config/env.js';
import AcademicTerm from '../src/models/AcademicTerm.js';
import Course from '../src/models/Course.js';
import Enrollment from '../src/models/Enrollment.js';
import StudentProfile from '../src/models/StudentProfile.js';
import User from '../src/models/User.js';
import CourseRecord from '../src/models/view_advisor_failed_unattended_courses_course_record_model.js';

const GRADES = ['A', 'A-', 'B+', 'B', 'B-', 'C+'];
const yearLabel = (start) => `${start}/${start + 1}`;
const LAST_COMPLETED_YEAR = 2025;

const SCENARIOS = [
  {
    email: 'omar.khaled@student.guc.edu.eg',
    passedThroughSemester: 2,
    failedCode: 'CSEN 301',
    registerCurrentSemester: false,
  },
  {
    email: 'mariam.sherif@student.guc.edu.eg',
    passedThroughSemester: 6,
    failedCode: null,
    registerCurrentSemester: true,
  },
  {
    email: 'youssef.ali@student.guc.edu.eg',
    passedThroughSemester: 7,
    failedCode: null,
    registerCurrentSemester: true,
  },
];

const cohortCourses = (courses, major, semester) =>
  courses.filter(
    (course) =>
      (course.recommendedSemester === semester && [major, 'All'].includes(course.major)) ||
      (course.additionalCohorts || []).some(
        (cohort) => cohort.major === major && cohort.semester === semester,
      ),
  );

async function ensureTerm(academicYear, season, status = 'Completed') {
  await AcademicTerm.updateOne(
    { academicYear, season },
    { $setOnInsert: { academicYear, season, status } },
    { upsert: true },
  );
  return AcademicTerm.findOne({ academicYear, season });
}

async function upsertEnrollment(studentId, courseId, termId, status, grade) {
  return Enrollment.updateOne(
    { student: studentId, course: courseId, term: termId },
    { $set: { status, grade }, $setOnInsert: { groupNumber: 1 } },
    { upsert: true, runValidators: true },
  );
}

if (env.mongoDnsServers.length) dns.setServers(env.mongoDnsServers);
await mongoose.connect(env.mongoUri, { dbName: env.mongoDbName, serverSelectionTimeoutMS: 15000 });

try {
  const courses = await Course.find({ recommendedSemester: { $ne: null } }).lean();
  const activeTerm =
    (await AcademicTerm.findOne({ status: 'Active' }).sort({ createdAt: -1 })) ||
    (await ensureTerm('2026/2027', 'Spring', 'Active'));

  const pastFailTerm = await ensureTerm('2025/2026', 'Spring', 'Completed');
  let seededCount = 0;

  for (const scenario of SCENARIOS) {
    const user = await User.findOne({ email: scenario.email, role: 'advising-student' });
    const profile = user && (await StudentProfile.findOne({ user: user._id }));
    if (!profile) {
      console.log(`skip ${scenario.email}: advising student not found (run seed:dev first)`);
      continue;
    }

    const totalSemesters = scenario.passedThroughSemester;
    const totalYears = Math.ceil(totalSemesters / 2);

    for (let sem = 1; sem <= totalSemesters; sem += 1) {
      const year = LAST_COMPLETED_YEAR - (totalYears - Math.ceil(sem / 2));
      const term = await ensureTerm(yearLabel(year), sem % 2 === 1 ? 'Winter' : 'Spring');
      const semCourses = cohortCourses(courses, profile.major, sem);
      for (let i = 0; i < semCourses.length; i += 1) {
        await upsertEnrollment(
          user._id,
          semCourses[i]._id,
          term._id,
          'completed',
          GRADES[(sem + i) % GRADES.length],
        );
      }
    }

    if (scenario.failedCode) {
      const failedCourse = courses.find((c) => c.code === scenario.failedCode);
      if (failedCourse) {
        await upsertEnrollment(user._id, failedCourse._id, pastFailTerm._id, 'completed', 'F');
        await CourseRecord.updateOne(
          { student: profile._id, course: failedCourse._id, term: pastFailTerm._id, attemptType: 'regular' },
          { $set: { gradePercentage: 38, mandatoryReasons: ['failed'] } },
          { upsert: true, runValidators: true },
        );
      }
    }

    if (scenario.registerCurrentSemester) {
      for (const course of cohortCourses(courses, profile.major, profile.currentSemester)) {
        await upsertEnrollment(user._id, course._id, activeTerm._id, 'registered', '');
      }
    }

    seededCount += 1;
    console.log(
      `seeded ${scenario.email} (${profile.studentId}, ${profile.major} sem ${profile.currentSemester})` +
        (scenario.failedCode ? ` — failed ${scenario.failedCode}` : ''),
    );
  }

  console.log(`Done: ${seededCount} roadmap demo student(s) updated.`);
} finally {
  await mongoose.disconnect();
}
