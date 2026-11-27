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
import { rebuildWorkflowFromStoredStatus } from '../services/workflowStatusService.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const SEED_PASSWORD = 'password123';

const STAFF = [
  { fullName: 'Seed Administrator', email: 'seed.admin@guc.edu.eg', role: ROLES.ADMINISTRATOR },
  { fullName: 'Seed Coordinator', email: 'seed.coordinator@guc.edu.eg', role: ROLES.COORDINATOR },
  { fullName: 'Mona Adel', email: 'seed.advisor1@guc.edu.eg', role: ROLES.ADVISOR },
  { fullName: 'Karim Fathy', email: 'seed.advisor2@guc.edu.eg', role: ROLES.ADVISOR },
  { fullName: 'Hala Samir', email: 'seed.advisor3@guc.edu.eg', role: ROLES.ADVISOR },
  { fullName: 'Tarek Nabil', email: 'seed.advisor4@guc.edu.eg', role: ROLES.ADVISOR },
  { fullName: 'Rania Mostafa', email: 'seed.advisor5@guc.edu.eg', role: ROLES.ADVISOR },
  { fullName: 'Hadwa Hassan', email: 'hadwa.hassan@guc.edu.eg', role: ROLES.ADVISOR, advisingStatus: 'pending' },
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
  { fullName: 'Adham Abdelkareem', email: 'adham.abdelkareem@student.guc.edu.eg', studentId: '52-10015', major: 'CS', currentSemester: 5, gpa: 3.3, reason: 'probation', advisor: null, status: 'Draft' },
  { fullName: 'Omar Hamedaly', email: 'omar.hamedaly@student.guc.edu.eg', studentId: '52-10016', major: 'CS', currentSemester: 6, gpa: 1.8, reason: 'unattended courses', advisor: 1, status: 'Draft' },
  { fullName: 'Ziad Eid', email: 'ziad.eid@student.guc.edu.eg', studentId: '52-10017', major: 'CS', currentSemester: 6, gpa: 1.7, reason: 'unattended courses', advisor: 2, status: 'Draft' },
  { fullName: 'Rana Moharam', email: 'rana.moharam@student.guc.edu.eg', studentId: '52-10018', major: 'CS', currentSemester: 6, gpa: 1.5, reason: 'unattended courses', advisor: 1, status: 'Draft' },
  { fullName: 'Jana Abdelaleem', email: 'jana.abdelaleem@student.guc.edu.eg', studentId: '52-10019', major: 'CS', currentSemester: 6, gpa: 1.9, reason: 'unattended courses', advisor: 2, status: 'Draft' },
  { fullName: 'Haya Abdelrazek', email: 'haya.abdelrazek@student.guc.edu.eg', studentId: '52-10020', major: 'CS', currentSemester: 6, gpa: 1.6, reason: 'unattended courses', advisor: 3, status: 'Draft' },
  { fullName: 'Ahmed Mounirmohamed', email: 'ahmed.mounirmohamed@student.guc.edu.eg', studentId: '52-10021', major: 'CS', currentSemester: 6, gpa: 2.0, reason: 'unattended courses', advisor: 4, status: 'Draft' },
  { fullName: 'Nada Elbeheiry', email: 'nada.elbeheiry@student.guc.edu.eg', studentId: '52-10022', major: 'CS', currentSemester: 6, gpa: 1.4, reason: 'unattended courses', advisor: 5, status: 'Draft' },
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
  season: 'Spring',
  dates: {
    termStart: new Date('2027-02-07T00:00:00.000Z'),
    teachingStart: new Date('2027-02-14T00:00:00.000Z'),
    teachingEnd: new Date('2027-05-27T00:00:00.000Z'),
    advisingDeadline: new Date('2027-02-28T23:59:59.000Z'),
    normalSwapDeadline: new Date('2027-02-21T23:59:59.000Z'),
    termEnd: new Date('2027-06-30T23:59:59.000Z'),
  },
};

const OFFERING_SETS = [
  { major: 'CS', semester: 1, lectureGroups: 3, labDay: 5, courses: [
    { code: 'CSEN 102', day: 0 }, { code: 'MATH 103', day: 1 }, { code: 'CHEMt 102', day: 2 },
    { code: 'PHYS 101', day: 3 }, { code: 'EDPT 201', day: 4 }, { code: 'CHEMp 102', day: null },
  ] },
  { major: 'CS', semester: 2, lectureGroups: 2, labDay: 5, courses: [
    { code: 'MATH 203', day: 0 }, { code: 'PHYS 202', day: 1 }, { code: 'CSEN 202', day: 2 },
    { code: 'ENGD 301', day: 3 }, { code: 'ELCT 201', day: 4 },
  ] },
  { major: 'CS', semester: 3, lectureGroups: 2, labDay: 5, courses: [
    { code: 'MATH 301', day: 0 }, { code: 'PHYSt 301', day: 1 }, { code: 'ELCT 301', day: 2 },
    { code: 'CSEN 301', day: 3 }, { code: 'PHYSp 301', day: null },
  ] },
  { major: 'CS', semester: 4, lectureGroups: 3, labDay: 'home', courses: [
    { code: 'MATH 401', day: 0 }, { code: 'CSEN 403', day: 1 }, { code: 'CSIS 402', day: 2 },
    { code: 'CSEN 401', day: 3 }, { code: 'ELCT 401', day: 4 }, { code: 'COMM 401', day: 5 },
  ] },
  { major: 'CS', semester: 5, lectureGroups: 3, labDay: 5, courses: [
    { code: 'MATH 501', day: 0 }, { code: 'CSEN 501', day: 1 }, { code: 'CSEN 503', day: 2 },
    { code: 'CSEN 605', day: 3 }, { code: 'CSEN 502', day: 4, doubleLecture: true },
  ] },
  { major: 'CS', semester: 6, lectureGroups: 2, labDay: 5, courses: [
    { code: 'CSEN 601', day: 0 }, { code: 'CSEN 602', day: 1 }, { code: 'MNGT 601', day: 2 },
    { code: 'CSEN 603', day: 3 }, { code: 'CSEN 604', day: 4 },
  ] },
  { major: 'CS', semester: 7, lectureGroups: 2, labDay: 5, courses: [
    { code: 'CSEN 701', day: 0 }, { code: 'CSEN 703', day: 1 }, { code: 'CSEN 702', day: 2 },
    { code: 'CSEN 704', day: null },
  ] },
  { major: 'DMET', semester: 7, lectureGroups: 2, labDay: 5, courses: [
    { code: 'CSEN 701', day: 0 }, { code: 'DMET 702', day: 1 }, { code: 'DMET 703', day: 2 },
    { code: 'DMET 704', day: 3 }, { code: 'DMET 706', day: null },
  ] },
  // Semester 10 (curriculum sheet, offered in Spring) so seeded semester-10 students get a schedule (Req 31).
  { major: 'CS', semester: 10, lectureGroups: 1, labDay: 5, courses: [
    { code: 'HUMA 1001', day: 0 }, { code: 'CSEN 1001', day: 1 }, { code: 'CSEN 1003', day: 2 },
    { code: 'CSEN 1002', day: null },
  ] },
];
const EXTRA_LECTURE_DAY = 5;
const DAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday'];
const PERIODS = [
  ['08:30', '10:00'],
  ['10:15', '11:45'],
  ['12:00', '13:30'],
  ['13:45', '15:15'],
  ['15:45', '17:15'],
];
const TUTORIAL_GROUPS = 30;
const LAB_GROUPS = 12;
// Req 30 allows one study group per lecture group, so a tutorial seats a whole study group:
// 60 seats lets every generated cohort (up to 158 students over 3 groups) get a schedule (Req 31).
const CAPACITY = { lecture: 400, tutorial: 60, lab: 60 };

const FIRST_NAMES = ['Ahmed', 'Mohamed', 'Omar', 'Youssef', 'Mariam', 'Nour', 'Salma', 'Hana', 'Karim', 'Laila', 'Ziad', 'Farida', 'Adam', 'Jana', 'Seif', 'Malak', 'Hamza', 'Rana', 'Ali', 'Dina'];
const LAST_NAMES = ['Hassan', 'Ibrahim', 'Mostafa', 'Khaled', 'Adel', 'Samir', 'Fathy', 'Nabil', 'Gamal', 'Sherif', 'Fawzy', 'Tamer', 'Ashraf', 'Saad', 'Kamal', 'Lotfy', 'Reda', 'Hany', 'Magdy', 'Wael'];
const GENERATED_COHORTS = [
  { major: 'CS', semester: 5, count: 150, idPrefix: '58-3' },
  { major: 'CS', semester: 3, count: 90, idPrefix: '60-4' },
  { major: 'DMET', semester: 7, count: 60, idPrefix: '56-5' },
  { major: 'CS', semester: 1, count: 90, idPrefix: '62-1' },
  { major: 'CS', semester: 2, count: 90, idPrefix: '61-5' },
  { major: 'CS', semester: 4, count: 90, idPrefix: '59-6' },
  { major: 'CS', semester: 6, count: 90, idPrefix: '57-7' },
  { major: 'CS', semester: 7, count: 60, idPrefix: '56-8' },
];

const codeKeyOf = (code) => String(code).trim().replace(/\s+/g, ' ').toLowerCase();
const courseFilter = (code) => ({ $or: [{ codeKey: codeKeyOf(code) }, { code }] });

const summary = { created: [], skipped: [], failed: [] };
const record = (wasCreated, label) => (wasCreated ? summary.created : summary.skipped).push(label);

async function upsertByFilter(Model, filter, values) {
  if (await Model.exists(filter)) return false;
  await Model.create(values);
  return true;
}

async function attempt(label, action) {
  try {
    return await action();
  } catch (error) {
    summary.failed.push(`${label}: ${error.message}`);
    return null;
  }
}

async function seedUser({ fullName, email, role, inactive = false, advisor = null, advisingStatus }, passwordHash) {
  const wasCreated = await upsertByFilter(User, { email }, {
    fullName,
    email,
    role,
    passwordHash,
    accountStatus: inactive ? 'inactive' : 'active',
    advisor: advisor?._id ?? null,
    advisorEmail: advisor?.email ?? null,
    ...(advisingStatus ? { advisingStatus } : {}),
  });
  record(wasCreated, `user ${email}`);
  return User.findOne({ email });
}

const emailFor = (fullName) => `${fullName.toLowerCase().replace(/\s+/g, '.')}@student.guc.edu.eg`;
const standingFor = (gpa) => (gpa >= 3.7 ? 'Probation' : 'Good Standing');

async function seedStudent(student, studentType, role, advisors, passwordHash) {
  // Reqs 4, 14, 15: only advising students ever get an advisor.
  const advisor = role === ROLES.ADVISING_STUDENT && student.advisor ? advisors[student.advisor - 1] : null;
  const user = await seedUser(
    { fullName: student.fullName, email: student.email || emailFor(student.fullName), role, inactive: student.inactive, advisor },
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
  const wasCreated = await upsertByFilter(
    StudentProfile,
    { $or: [{ studentId: student.studentId }, { user: user._id }] },
    profile,
  );
  record(wasCreated, `student profile ${student.studentId}`);
}

async function seedCourses() {
  const curriculum = JSON.parse(fs.readFileSync(path.join(__dirname, 'curriculumData.json'), 'utf-8'));
  for (const course of curriculum) {
    await attempt(`course ${course.code}`, async () => {
      const wasCreated = await upsertByFilter(Course, courseFilter(course.code), {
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
        ...(course.additionalCohorts ? { additionalCohorts: course.additionalCohorts } : {}),
      });
      record(wasCreated, `course ${course.code}`);
    });
  }

  for (const elective of ELECTIVES) {
    await attempt(`elective ${elective.code}`, async () => {
      const wasCreated = await upsertByFilter(Course, courseFilter(elective.code), {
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
    });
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

function buildSlots(course, config, set, labIndex) {
  const code = course.code.replace(/\s+/g, '');
  const groups = set.lectureGroups;
  const freePeriods = PERIODS.slice(groups);
  const slots = [];
  if ((course.lectureHours || 0) > 0 && config.day !== null) {
    for (let group = 1; group <= groups; group += 1) {
      const days = config.doubleLecture ? [DAYS[config.day], DAYS[EXTRA_LECTURE_DAY]] : [DAYS[config.day]];
      days.forEach((day, session) => {
        const [startTime, endTime] = PERIODS[group - 1];
        slots.push({ componentType: 'lecture', groupNumber: `L${group}`, day, startTime, endTime, location: `H.${code}.L${group}.${session + 1}`, capacity: CAPACITY.lecture });
      });
    }
  }
  if ((course.tutorialHours || 0) > 0 && config.day !== null) {
    for (let group = 1; group <= TUTORIAL_GROUPS; group += 1) {
      const [startTime, endTime] = freePeriods[(group - 1) % freePeriods.length];
      slots.push({ componentType: 'tutorial', groupNumber: `T${group}`, day: DAYS[config.day], startTime, endTime, location: `C7.${code}.T${group}`, capacity: CAPACITY.tutorial });
    }
  }
  if ((course.labHours || 0) > 0) {
    const onHomeDay = set.labDay === 'home' && config.day !== null;
    const hasDoubleLecture = set.courses.some((item) => item.doubleLecture);
    const periods = onHomeDay || (set.labDay === EXTRA_LECTURE_DAY && hasDoubleLecture) ? freePeriods : PERIODS;
    const day = onHomeDay ? DAYS[config.day] : DAYS[set.labDay === 'home' ? EXTRA_LECTURE_DAY : set.labDay];
    for (let group = 1; group <= LAB_GROUPS; group += 1) {
      const [startTime, endTime] = periods[(onHomeDay ? group - 1 : labIndex + group - 1) % periods.length];
      slots.push({ componentType: 'lab', groupNumber: `Lab${group}`, day, startTime, endTime, location: `C6.${code}.Lab${group}`, capacity: CAPACITY.lab });
    }
  }
  return slots;
}

async function seedOfferings(term) {
  const plans = new Map();
  for (const set of OFFERING_SETS) {
    let labIndex = 0;
    for (const config of set.courses) {
      const label = `${set.major} ${set.semester}`;
      if (plans.has(config.code)) {
        plans.get(config.code).eligibleGroups.push(label);
        continue;
      }
      plans.set(config.code, { config, set, labIndex, eligibleGroups: [label] });
      if (config.labs !== false) labIndex += 1;
    }
  }

  const curriculum = JSON.parse(fs.readFileSync(path.join(__dirname, 'curriculumData.json'), 'utf-8'));
  for (const [code, plan] of plans) {
    await attempt(`offering ${code}`, async () => {
      const course = await Course.findOne(courseFilter(code));
      if (!course) {
        summary.skipped.push(`offering ${code} (course ${code} not found)`);
        return;
      }
      const hours = curriculum.find((item) => item.code === code) || course;
      const slots = buildSlots({ code, lectureHours: hours.lectureHours, tutorialHours: hours.tutorialHours, labHours: hours.labHours }, plan.config, plan.set, plan.labIndex);
      if (slots.length === 0) {
        summary.skipped.push(`offering ${code} (no lecture, tutorial or lab hours)`);
        return;
      }
      const wasCreated = await upsertByFilter(CourseOffering, { course: course._id, term: term._id }, {
        course: course._id,
        term: term._id,
        academicYear: term.academicYear,
        instructors: [],
        eligibleGroups: plan.eligibleGroups,
        published: true,
        slots,
      });
      record(wasCreated, `offering ${code}`);
    });
  }
}

function generatedStudents() {
  return GENERATED_COHORTS.flatMap((cohort, cohortIndex) =>
    Array.from({ length: cohort.count }, (_, index) => {
      const number = index + 1;
      const studentId = `${cohort.idPrefix}${String(number).padStart(4, '0')}`;
      const firstName = FIRST_NAMES[(number * 7 + cohortIndex) % FIRST_NAMES.length];
      const lastName = LAST_NAMES[(number * 3 + cohortIndex * 5) % LAST_NAMES.length];
      return {
        fullName: `${firstName} ${lastName}`,
        email: `${firstName}.${lastName}.${studentId.replace('-', '')}@student.guc.edu.eg`.toLowerCase(),
        studentId,
        major: cohort.major,
        currentSemester: cohort.semester,
        gpa: Math.round((0.7 + ((number * 37) % 290) / 100) * 100) / 100,
        inactive: number % 30 === 0,
      };
    }),
  );
}

async function seedGeneratedStudents(passwordHash) {
  const students = generatedStudents();
  const emails = students.map((student) => student.email);
  const existingEmails = new Set((await User.find({ email: { $in: emails } }).select('email')).map((user) => user.email));
  const newUsers = students
    .filter((student) => !existingEmails.has(student.email))
    .map((student) => ({
      fullName: student.fullName,
      email: student.email,
      role: ROLES.NORMAL_STUDENT,
      passwordHash,
      accountStatus: student.inactive ? 'inactive' : 'active',
    }));
  if (newUsers.length > 0) await User.insertMany(newUsers);

  const users = await User.find({ email: { $in: emails } }).select('_id email');
  const userIdByEmail = new Map(users.map((user) => [user.email, user._id]));
  const existingProfiles = await StudentProfile.find({
    $or: [{ studentId: { $in: students.map((student) => student.studentId) } }, { user: { $in: users.map((user) => user._id) } }],
  }).select('studentId user');
  const takenIds = new Set(existingProfiles.map((profile) => profile.studentId));
  const takenUsers = new Set(existingProfiles.map((profile) => String(profile.user)));
  const newProfiles = students
    .filter((student) => userIdByEmail.has(student.email))
    .filter((student) => !takenIds.has(student.studentId) && !takenUsers.has(String(userIdByEmail.get(student.email))))
    .map((student) => ({
      user: userIdByEmail.get(student.email),
      studentId: student.studentId,
      studentType: 'Normal Student',
      faculty: 'MET',
      major: student.major,
      currentSemester: student.currentSemester,
      gpa: student.gpa,
      academicStanding: standingFor(student.gpa),
    }));
  if (newProfiles.length > 0) await StudentProfile.insertMany(newProfiles);

  record(newProfiles.length > 0, `${newProfiles.length} generated normal students (${students.length - newProfiles.length} already existed)`);
}

async function seedDevData() {
  await connectDatabase();
  console.info(`Seeding database "${env.mongoDbName}" (existing data is never changed or deleted)...`);

  const passwordHash = await bcrypt.hash(SEED_PASSWORD, 10);
  const staff = [];
  for (const member of STAFF) {
    const user = await attempt(`user ${member.email}`, () => seedUser(member, passwordHash));
    if (user) staff.push(user);
  }
  const advisors = STAFF.filter((member) => member.role === ROLES.ADVISOR).map(
    (member) => staff.find((user) => user.email === member.email) || null,
  );

  for (const student of ADVISING_STUDENTS) {
    await attempt(`student ${student.studentId}`, () =>
      seedStudent(student, 'Advising Student', ROLES.ADVISING_STUDENT, advisors, passwordHash),
    );
  }
  for (const student of NORMAL_STUDENTS) {
    await attempt(`student ${student.studentId}`, () =>
      seedStudent(student, 'Normal Student', ROLES.NORMAL_STUDENT, advisors, passwordHash),
    );
  }

  await attempt('generated students', () => seedGeneratedStudents(passwordHash));

  await seedCourses();
  const term = await attempt(`term ${SEED_TERM.season} ${SEED_TERM.academicYear}`, seedTerm);
  if (term) await seedOfferings(term);
  // Req 6: turn the seeded demo statuses into workflow actions and recalculate them.
  await attempt('workflow statuses', () => rebuildWorkflowFromStoredStatus());
  await attempt('student search profiles', syncAllStudentSearchProfiles);

  console.info(`\nCreated ${summary.created.length}:`);
  summary.created.forEach((item) => console.info(`  + ${item}`));
  console.info(`Already existed, left unchanged ${summary.skipped.length}:`);
  summary.skipped.forEach((item) => console.info(`  = ${item}`));
  if (summary.failed.length > 0) {
    console.error(`Failed ${summary.failed.length}:`);
    summary.failed.forEach((item) => console.error(`  ! ${item}`));
    process.exitCode = 1;
  }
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
