import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { connectDatabase } from '../config/database.js';
import { env } from '../config/env.js';
import { ROLES } from '../constants/roles.js';
import AcademicTerm from '../models/AcademicTerm.js';
import Course from '../models/Course.js';
import CourseOffering from '../models/CourseOffering.js';
import StudentProfile, { syncAllStudentSearchProfiles } from '../models/StudentProfile.js';
import User from '../models/User.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const SEED_PASSWORD = 'Seed@2026';

const STAFF = [
  { fullName: 'Seed Administrator', email: 'seed.admin@guc.edu.eg', role: ROLES.ADMINISTRATOR },
  { fullName: 'Seed Coordinator', email: 'seed.coordinator@guc.edu.eg', role: ROLES.COORDINATOR },
  { fullName: 'Mona Adel', email: 'seed.advisor1@guc.edu.eg', role: ROLES.ADVISOR },
  { fullName: 'Karim Fathy', email: 'seed.advisor2@guc.edu.eg', role: ROLES.ADVISOR },
  { fullName: 'Hala Samir', email: 'seed.advisor3@guc.edu.eg', role: ROLES.ADVISOR },
  { fullName: 'Tarek Nabil', email: 'seed.advisor4@guc.edu.eg', role: ROLES.ADVISOR },
  { fullName: 'Rania Mostafa', email: 'seed.advisor5@guc.edu.eg', role: ROLES.ADVISOR },
];

const ADVISING_STUDENTS = [
  { fullName: 'Ahmed Hassan', studentId: '52-10001', major: 'CS', currentSemester: 5, gpa: 3.85, reason: 'probation', advisor: 1, status: 'Draft' },
  { fullName: 'Salma Youssef', studentId: '52-10002', major: 'DMET', currentSemester: 6, gpa: 2.1, reason: 'more than two failed courses in a season', advisor: 1, status: 'Ready for Student Review' },
  { fullName: 'Omar Khaled', studentId: '55-10003', major: 'CS', currentSemester: 3, gpa: 1.9, reason: 'unattended courses', advisor: 2, status: 'Not Started' },
  { fullName: 'Nour Ibrahim', studentId: '58-10004', major: 'CS', currentSemester: 2, gpa: 2.6, reason: 'undeclared CS or DMET major', advisor: null, status: 'Not Started' },
  { fullName: 'Youssef Ali', studentId: '49-10005', major: 'DMET', currentSemester: 8, gpa: 2.4, reason: 'transfer from another major/university', advisor: 2, status: 'Processed' },
  { fullName: 'Mariam Sherif', studentId: '52-10006', major: 'CS', currentSemester: 7, gpa: 4.1, reason: 'probation', advisor: 3, status: 'Draft' },
  { fullName: 'Hassan Mahmoud', studentId: '46-10007', major: 'CS', currentSemester: 10, gpa: 2.9, reason: 'more than two failed courses in a season', advisor: 3, status: 'Reopened' },
  { fullName: 'Laila Fawzy', studentId: '55-10008', major: 'DMET', currentSemester: 4, gpa: 3.75, reason: 'probation', advisor: 4, status: 'Ready for Student Review' },
  { fullName: 'Mostafa Gamal', studentId: '52-10009', major: 'CS', currentSemester: 6, gpa: 2.2, reason: 'unattended courses', advisor: 4, status: 'Processed', inactive: true },
  { fullName: 'Farida Nasser', studentId: '49-10010', major: 'DMET', currentSemester: 9, gpa: 1.6, reason: 'more than two failed courses in a season', advisor: 5, status: 'Draft' },
  { fullName: 'Ziad Ramy', studentId: '58-10011', major: 'DMET', currentSemester: 3, gpa: 3.95, reason: 'probation', advisor: 5, status: 'Not Started' },
  { fullName: 'Habiba Tamer', studentId: '55-10012', major: 'CS', currentSemester: 4, gpa: 2.0, reason: 'transfer from another major/university', advisor: null, status: 'Not Started', inactive: true },
  { fullName: 'Adham Wael', studentId: '52-10013', major: 'CS', currentSemester: 8, gpa: 3.3, reason: 'unattended courses', advisor: 1, status: 'Ready for Student Review' },
  { fullName: 'Jana Hesham', studentId: '49-10014', major: 'DMET', currentSemester: 10, gpa: 2.7, reason: 'more than two failed courses in a season', advisor: 2, status: 'Processed' },
];

const NORMAL_STUDENTS = [
  { fullName: 'Seif Ashraf', studentId: '58-20001', major: 'CS', currentSemester: 5, gpa: 1.2 },
  { fullName: 'Malak Hany', studentId: '58-20002', major: 'CS', currentSemester: 5, gpa: 1.8 },
  { fullName: 'Kareem Osama', studentId: '58-20003', major: 'CS', currentSemester: 5, gpa: 2.3 },
  { fullName: 'Lina Magdy', studentId: '58-20004', major: 'CS', currentSemester: 5, gpa: 0.9 },
  { fullName: 'Hamza Walid', studentId: '58-20005', major: 'CS', currentSemester: 5, gpa: 2.8 },
  { fullName: 'Dina Ehab', studentId: '58-20006', major: 'CS', currentSemester: 5, gpa: 1.5 },
  { fullName: 'Yassin Reda', studentId: '58-20007', major: 'CS', currentSemester: 5, gpa: 3.1 },
  { fullName: 'Rawan Atef', studentId: '58-20008', major: 'CS', currentSemester: 5, gpa: 2.0, inactive: true },
  { fullName: 'Ali Shawky', studentId: '58-20009', major: 'DMET', currentSemester: 5, gpa: 1.7 },
  { fullName: 'Nada Fares', studentId: '58-20010', major: 'DMET', currentSemester: 5, gpa: 2.5 },
  { fullName: 'Mohamed Saad', studentId: '58-20011', major: 'DMET', currentSemester: 5, gpa: 1.1 },
  { fullName: 'Aya Kamal', studentId: '61-20012', major: 'CS', currentSemester: 3, gpa: 2.2 },
  { fullName: 'Fady Nabil', studentId: '61-20013', major: 'CS', currentSemester: 3, gpa: 1.4 },
  { fullName: 'Reem Adel', studentId: '61-20014', major: 'CS', currentSemester: 3, gpa: 3.0 },
  { fullName: 'Tamer Hosny', studentId: '55-20015', major: 'DMET', currentSemester: 7, gpa: 1.9 },
  { fullName: 'Sara Lotfy', studentId: '55-20016', major: 'DMET', currentSemester: 7, gpa: 2.6 },
];

const ELECTIVES = [
  { code: 'CSEN 1061', name: 'Machine Learning', major: 'CS' },
  { code: 'CSEN 1062', name: 'Natural Language Processing', major: 'CS' },
  { code: 'CSEN 1063', name: 'Cloud Computing', major: 'CS' },
  { code: 'CSEN 1064', name: 'Software Testing', major: 'CS' },
  { code: 'CSEN 1065', name: 'Distributed Systems', major: 'CS' },
  { code: 'DMET 1061', name: 'Game Development', major: 'DMET' },
  { code: 'DMET 1062', name: 'Augmented and Virtual Reality', major: 'DMET' },
  { code: 'DMET 1063', name: 'Human Computer Interaction', major: 'DMET' },
  { code: 'DMET 1064', name: 'Medical Image Analysis', major: 'DMET' },
  { code: 'DMET 1065', name: '3D Modeling and Rendering', major: 'DMET' },
];

const SEED_TERM = {
  academicYear: '2026/2027',
  season: 'Winter',
  dates: {
    termStart: new Date('2026-09-20T00:00:00.000Z'),
    teachingStart: new Date('2026-09-27T00:00:00.000Z'),
    teachingEnd: new Date('2027-01-07T00:00:00.000Z'),
    advisingDeadline: new Date('2026-10-15T23:59:59.000Z'),
    normalSwapDeadline: new Date('2026-10-08T23:59:59.000Z'),
    termEnd: new Date('2027-01-31T23:59:59.000Z'),
  },
};

const OFFERED_COURSE_CODES = ['MATH 501', 'CSEN 501', 'CSEN 503', 'CSEN 605', 'CSEN 502'];
const DAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday'];
const PERIODS = [
  ['08:30', '10:00'],
  ['10:15', '11:45'],
  ['12:00', '13:30'],
  ['13:45', '15:15'],
  ['15:45', '17:15'],
];
const TUTORIAL_GROUPS = 4;

const codeKeyOf = (code) => String(code).trim().replace(/\s+/g, ' ').toLowerCase();

const summary = { created: [], skipped: [] };
const record = (wasCreated, label) => (wasCreated ? summary.created : summary.skipped).push(label);

async function upsertByFilter(Model, filter, values) {
  if (await Model.exists(filter)) return false;
  await Model.create(values);
  return true;
}

async function seedUser({ fullName, email, role, inactive = false, advisor = null }, passwordHash) {
  const wasCreated = await upsertByFilter(User, { email }, {
    fullName,
    email,
    role,
    passwordHash,
    accountStatus: inactive ? 'inactive' : 'active',
    advisor: advisor?._id ?? null,
    advisorEmail: advisor?.email ?? null,
  });
  record(wasCreated, `user ${email}`);
  return User.findOne({ email });
}

const emailFor = (fullName) => `${fullName.toLowerCase().replace(/\s+/g, '.')}@student.guc.edu.eg`;
const standingFor = (gpa) => (gpa >= 3.7 ? 'Probation' : 'Good Standing');

async function seedStudent(student, studentType, role, advisors, passwordHash) {
  const advisor = student.advisor ? advisors[student.advisor - 1] : null;
  const user = await seedUser(
    { fullName: student.fullName, email: emailFor(student.fullName), role, inactive: student.inactive, advisor },
    passwordHash,
  );
  const profile = {
    user: user._id,
    studentId: student.studentId,
    studentType,
    faculty: 'MET',
    major: student.major,
    currentSemester: student.currentSemester,
    gpa: student.gpa,
    academicStanding: standingFor(student.gpa),
    advisor: advisor?._id ?? null,
  };
  if (student.reason) {
    profile.advisingReason = student.reason;
    profile.scheduleStatus = student.status;
    profile.workflowStatus = student.status;
    profile.workflowUpdatedAt = new Date();
  }
  const wasCreated = await upsertByFilter(StudentProfile, { studentId: student.studentId }, profile);
  record(wasCreated, `student profile ${student.studentId}`);
}

async function seedCourses() {
  const curriculum = JSON.parse(fs.readFileSync(path.join(__dirname, 'curriculumData.json'), 'utf-8'));
  for (const course of curriculum) {
    const wasCreated = await upsertByFilter(Course, { codeKey: codeKeyOf(course.code) }, {
      code: course.code,
      codeKey: codeKeyOf(course.code),
      name: course.name,
      creditHours: course.creditHours || 4,
      lectureHours: course.lectureHours ?? 2,
      tutorialHours: course.tutorialHours ?? 2,
      labHours: course.labHours ?? 0,
      courseType: course.courseType || 'core',
      faculty: course.faculty || 'MET',
      major: course.major || 'All',
      recommendedSemester: course.recommendedSemester || 1,
      offeringSeasons: course.offeringSeasons || ['Winter', 'Spring'],
      prerequisites: (course.rawPrereqs || []).map((code) => String(code).trim().replace(/\s+/g, ' ')),
    });
    record(wasCreated, `course ${course.code}`);
  }

  for (const elective of ELECTIVES) {
    const wasCreated = await upsertByFilter(Course, { codeKey: codeKeyOf(elective.code) }, {
      code: elective.code,
      codeKey: codeKeyOf(elective.code),
      name: elective.name,
      creditHours: 4,
      lectureHours: 2,
      tutorialHours: 2,
      labHours: 0,
      courseType: 'elective',
      faculty: elective.major,
      major: elective.major,
      recommendedSemester: null,
      offeringSeasons: ['Winter', 'Spring'],
      prerequisites: [],
    });
    record(wasCreated, `elective ${elective.code}`);
  }
}

async function seedTerm() {
  const hasActiveTerm = await AcademicTerm.exists({ status: 'Active' });
  const wasCreated = await upsertByFilter(
    AcademicTerm,
    { academicYear: SEED_TERM.academicYear, season: SEED_TERM.season },
    { ...SEED_TERM, status: hasActiveTerm ? 'Upcoming' : 'Active' },
  );
  record(wasCreated, `term ${SEED_TERM.season} ${SEED_TERM.academicYear}`);
  return AcademicTerm.findOne({ academicYear: SEED_TERM.academicYear, season: SEED_TERM.season });
}

function buildSlots(course, courseIndex) {
  const code = course.code.replace(/\s+/g, '');
  const slots = [];
  const lectureGroups = Math.max(1, Math.ceil((course.lectureHours || 2) / 2));
  for (let group = 1; group <= 2; group += 1) {
    for (let session = 0; session < lectureGroups; session += 1) {
      const [startTime, endTime] = PERIODS[group - 1];
      slots.push({
        componentType: 'lecture',
        groupNumber: `L${group}`,
        day: session === 0 ? DAYS[courseIndex] : DAYS[5],
        startTime,
        endTime,
        location: `H${courseIndex + 1}${group}${session}`,
        capacity: 150,
      });
    }
  }
  if ((course.tutorialHours || 0) > 0) {
    for (let group = 1; group <= TUTORIAL_GROUPS; group += 1) {
      const [startTime, endTime] = PERIODS[2 + ((group - 1) % 3)];
      slots.push({
        componentType: 'tutorial',
        groupNumber: `T${group}`,
        day: DAYS[courseIndex],
        startTime,
        endTime,
        location: `C7.${code}.T${group}`,
        capacity: 30,
      });
    }
  }
  if ((course.labHours || 0) > 0) {
    for (let group = 1; group <= TUTORIAL_GROUPS; group += 1) {
      const [startTime, endTime] = PERIODS[2 + ((group - 1) % 3)];
      slots.push({
        componentType: 'lab',
        groupNumber: `Lab${group}`,
        day: DAYS[5],
        startTime,
        endTime,
        location: `C6.${code}.Lab${group}`,
        capacity: 25,
      });
    }
  }
  return slots;
}

async function seedOfferings(term) {
  for (const [courseIndex, code] of OFFERED_COURSE_CODES.entries()) {
    const course = await Course.findOne({ codeKey: codeKeyOf(code) });
    if (!course) {
      summary.skipped.push(`offering ${code} (course missing)`);
      continue;
    }
    const wasCreated = await upsertByFilter(CourseOffering, { course: course._id, term: term._id }, {
      course: course._id,
      term: term._id,
      academicYear: term.academicYear,
      instructors: [],
      eligibleGroups: ['CS 5'],
      published: true,
      slots: buildSlots(course, courseIndex),
    });
    record(wasCreated, `offering ${code}`);
  }
}

async function seedDevData() {
  await connectDatabase();
  console.info(`Seeding database "${env.mongoDbName}" (existing data is never changed or deleted)...`);

  const passwordHash = await bcrypt.hash(SEED_PASSWORD, 10);
  const staff = [];
  for (const member of STAFF) staff.push(await seedUser(member, passwordHash));
  const advisors = staff.filter((member) => member.role === ROLES.ADVISOR);

  for (const student of ADVISING_STUDENTS) {
    await seedStudent(student, 'Advising Student', ROLES.ADVISING_STUDENT, advisors, passwordHash);
  }
  for (const student of NORMAL_STUDENTS) {
    await seedStudent(student, 'Normal Student', ROLES.NORMAL_STUDENT, advisors, passwordHash);
  }

  await seedCourses();
  const term = await seedTerm();
  await seedOfferings(term);
  await syncAllStudentSearchProfiles();

  console.info(`\nCreated ${summary.created.length}:`);
  summary.created.forEach((item) => console.info(`  + ${item}`));
  console.info(`Already existed, left unchanged ${summary.skipped.length}:`);
  summary.skipped.forEach((item) => console.info(`  = ${item}`));
  console.info('\nSeeded accounts share the password in SEED_PASSWORD (server/src/utils/seedDevData.js).');
  console.info('Staff: seed.admin@guc.edu.eg, seed.coordinator@guc.edu.eg, seed.advisor1..5@guc.edu.eg');
  console.info('Students: firstname.lastname@student.guc.edu.eg (e.g. ahmed.hassan@student.guc.edu.eg)');
}

seedDevData()
  .catch((error) => {
    console.error('Seeding failed:', error.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
