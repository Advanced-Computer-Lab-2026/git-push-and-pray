// Reqs 54-56 test data: academic history and transcripts for two seeded advising students.
// Idempotent (safe to re-run): every row is upserted by its natural key and nothing is deleted.
//  - past academic terms (2023/2024 … 2025/2026) are created only if missing; existing terms are untouched,
//  - completed enrollments with letter grades for each finished semester of the curriculum sheet,
//  - one failed course passed in the First Makeup, one passed only in the Second Makeup
//    (stored as course records, like Reqs 59-60),
//  - a Summer course, and registered enrollments for the current semester.
//
//   npm run seed:records --workspace=@guc-schedule/server
//   (or: node server/scripts/seedAcademicRecords.mjs)
import dns from 'node:dns';
import mongoose from 'mongoose';
import { env } from '../src/config/env.js';
import AcademicTerm from '../src/models/AcademicTerm.js';
import Course from '../src/models/Course.js';
import Enrollment from '../src/models/Enrollment.js';
import StudentProfile from '../src/models/StudentProfile.js';
import User from '../src/models/User.js';
import CourseRecord from '../src/models/view_advisor_failed_unattended_courses_course_record_model.js';

const STUDENTS = ['ahmed.hassan@student.guc.edu.eg', 'salma.youssef@student.guc.edu.eg'];
const CURRENT_TERM = { academicYear: '2026/2027', season: 'Winter' };
const LAST_COMPLETED_YEAR = 2025; // 2025/2026
const GRADES = ['A', 'B+', 'A-', 'B', 'C+', 'B-', 'A', 'C'];

const yearLabel = (start) => `${start}/${start + 1}`;
const counts = { termsCreated: 0, enrollmentsCreated: 0, enrollmentsExisting: 0, recordsCreated: 0, recordsExisting: 0 };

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
  else counts.enrollmentsExisting += 1;
}

async function upsertRecord(profileId, course, term, attemptType, gradePercentage) {
  const result = await CourseRecord.updateOne(
    { student: profileId, course: course._id, term: term._id, attemptType },
    { $set: { gradePercentage, mandatoryReasons: gradePercentage < 50 ? ['failed'] : [] } },
    { upsert: true, runValidators: true },
  );
  if (result.upsertedCount) counts.recordsCreated += 1;
  else counts.recordsExisting += 1;
}

// Courses the curriculum sheet places in semester `semester` of `major`.
const cohortCourses = (courses, major, semester) => courses.filter((course) =>
  (course.recommendedSemester === semester && [major, 'All'].includes(course.major))
  || (course.additionalCohorts || []).some((cohort) => cohort.major === major && cohort.semester === semester));

if (env.mongoDnsServers.length) dns.setServers(env.mongoDnsServers);
await mongoose.connect(env.mongoUri, { dbName: env.mongoDbName, serverSelectionTimeoutMS: 15000 });

try {
  const courses = await Course.find({ recommendedSemester: { $ne: null } }).lean();
  const currentTerm = await AcademicTerm.findOne(CURRENT_TERM);
  if (!currentTerm) throw new Error(`Current term ${CURRENT_TERM.season} ${CURRENT_TERM.academicYear} not found.`);
  const summerTerm = await ensureTerm(yearLabel(LAST_COMPLETED_YEAR), 'Summer');

  for (const email of STUDENTS) {
    const user = await User.findOne({ email, role: 'advising-student' });
    const profile = user && await StudentProfile.findOne({ user: user._id });
    if (!profile) {
      console.log(`skip ${email}: advising student not found`);
      continue;
    }

    const lastSemester = profile.currentSemester - 1;
    const lastYearIndex = Math.ceil(lastSemester / 2);
    const failed = [];

    for (let semester = 1; semester <= lastSemester; semester += 1) {
      // Odd semesters are Winter terms, even semesters Spring; the last finished one is in 2025/2026.
      const term = await ensureTerm(
        yearLabel(LAST_COMPLETED_YEAR - (lastYearIndex - Math.ceil(semester / 2))),
        semester % 2 === 1 ? 'Winter' : 'Spring',
      );
      const semesterCourses = cohortCourses(courses, profile.major, semester);
      for (let index = 0; index < semesterCourses.length; index += 1) {
        const course = semesterCourses[index];
        // In the last two finished semesters the first course is failed in the regular exam.
        const fails = semester >= lastSemester - 1 && index === 0;
        await upsertEnrollment(user._id, course, term, 'completed', fails ? 'F' : GRADES[(semester + index) % GRADES.length]);
        if (fails) failed.push({ course, term });
      }
    }

    // Makeups: the older failure is passed in the First Makeup; the newer one fails the
    // First Makeup and is passed in the Second Makeup.
    if (failed[0]) await upsertRecord(profile._id, failed[0].course, failed[0].term, 'first-makeup', 68);
    if (failed[1]) {
      await upsertRecord(profile._id, failed[1].course, failed[1].term, 'first-makeup', 41);
      await upsertRecord(profile._id, failed[1].course, failed[1].term, 'second-makeup', 57);
    }

    // A Summer course (once): the first humanities course the student has not taken yet.
    const pastEnrollments = await Enrollment.find({ student: user._id, term: { $ne: currentTerm._id } }).select('course term').lean();
    const taken = new Set(pastEnrollments.map((e) => String(e.course)));
    if (!pastEnrollments.some((e) => String(e.term) === String(summerTerm._id))) {
      const summerCourse = courses.find((course) => course.courseType === 'huma' && !taken.has(String(course._id)));
      if (summerCourse) {
        await upsertEnrollment(user._id, summerCourse, summerTerm, 'completed', 'B+');
        taken.add(String(summerCourse._id));
      }
    }

    // Current semester: registered in the current term.
    for (const course of cohortCourses(courses, profile.major, profile.currentSemester)) {
      if (!taken.has(String(course._id))) await upsertEnrollment(user._id, course, currentTerm, 'registered', '');
    }

    console.log(`${email} (${profile.studentId}, ${profile.major} semester ${profile.currentSemester}): semesters 1-${lastSemester} completed, ${failed.length} makeup course(s)`);
  }

  console.log(JSON.stringify(counts));
} finally {
  await mongoose.disconnect();
}
