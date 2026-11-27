import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ROLES } from '../server/src/constants/roles.js';
import { ADVISING_STUDENT_STATUSES, NORMAL_STUDENT_STATUSES } from '../server/src/constants/workflow.js';
import { connectDatabase } from '../server/src/config/database.js';
import AcademicTerm from '../server/src/models/AcademicTerm.js';
import Course from '../server/src/models/Course.js';
import CourseOffering from '../server/src/models/CourseOffering.js';
import Notification from '../server/src/models/Notification.js';
import Schedule from '../server/src/models/Schedule.js';
import StudentProfile, { syncAllStudentSearchProfiles } from '../server/src/models/StudentProfile.js';
import StudentSchedulingPreference from '../server/src/models/StudentSchedulingPreference.js';
import User from '../server/src/models/User.js';
import CourseAttendance from '../server/src/models/view_advisor_failed_unattended_courses_attendance_model.js';
import CourseRecord from '../server/src/models/view_advisor_failed_unattended_courses_course_record_model.js';
import SchedulingPreference from '../server/src/models/view_advisor_schedule_model.js';
import Wallet from '../server/src/models/Wallet.js';
import WalletTransaction from '../server/src/models/WalletTransaction.js';
import { toCodeKey } from '../server/src/services/courseImportService.js';
import { rebuildWorkflowFromStoredStatus } from '../server/src/services/workflowStatusService.js';

const DEMO_PASSWORD = process.env.SEED_DEFAULT_PASSWORD || 'Password123!';
const SEED_NAMESPACE = 'demo.seed';
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Saturday'];
const WORKFLOW_STATES = [
  'Not Started',
  'Draft',
  'Ready for Student Review',
  'Change Request Pending',
  'Pending Approval',
  'Awaiting Payment Choice',
  'Deferred to Next Installment',
  'Ready to Process',
  'Processed',
  'Reopened',
];
const SCHEDULE_STATES = [
  'Not Started',
  'Draft',
  'Ready for Student Review',
  'Pending Advisor Review',
  'Approved',
  'Registered',
  'Processed',
  'Reopened',
];
const ADVISING_REASONS = [
  'probation',
  'more than two failed courses in a season',
  'unattended courses',
  'undeclared CS or DMET major',
  'transfer from another major/university',
];
const REQUEST_TYPES = [
  'Slot Change',
  'Mandatory Course Removal',
  'Extra Hours',
  'Exit Exam',
  'Graduation Plan',
];

const COURSE_DATA = [
  { code: 'CSEN 102', name: 'Introduction to Computer Science', creditHours: 6, courseType: 'core', faculty: 'MET', recommendedSemester: 1, offeringSeason: 'Winter', prerequisites: [] },
  { code: 'MATH 103', name: 'Mathematics I', creditHours: 8, courseType: 'core', faculty: 'MET', recommendedSemester: 1, offeringSeason: 'Winter', prerequisites: [] },
  { code: 'CHEMp 102', name: 'Chemistry', creditHours: 2, courseType: 'core', faculty: 'MET', recommendedSemester: 1, offeringSeason: 'Winter', prerequisites: [] },
  { code: 'PHYS 101', name: 'Physics', creditHours: 5, courseType: 'core', faculty: 'MET', recommendedSemester: 1, offeringSeason: 'Spring', prerequisites: [] },
  { code: 'CSEN 202', name: 'Introduction to Computer Programming', creditHours: 6, courseType: 'core', faculty: 'CS', recommendedSemester: 2, offeringSeason: 'Spring', prerequisites: ['CSEN 102'] },
  { code: 'MATH 203', name: 'Mathematics II', creditHours: 8, courseType: 'core', faculty: 'DMET', recommendedSemester: 2, offeringSeason: 'Spring', prerequisites: ['MATH 103'] },
  { code: 'CSEN 301', name: 'Data Structures and Algorithms', creditHours: 6, courseType: 'core', faculty: 'CS', recommendedSemester: 3, offeringSeason: 'Winter', prerequisites: ['CSEN 202'] },
  { code: 'DMET 201', name: 'Digital Media Fundamentals', creditHours: 4, courseType: 'core', faculty: 'DMET', recommendedSemester: 3, offeringSeason: 'Winter', prerequisites: ['CSEN 102'] },
  { code: 'CSEN 401', name: 'Software Engineering', creditHours: 6, courseType: 'elective', faculty: 'CS', recommendedSemester: null, offeringSeason: 'Spring', prerequisites: ['CSEN 301'] },
  { code: 'HUMA 101', name: 'Academic English', creditHours: 3, courseType: 'huma', faculty: 'MET', recommendedSemester: 1, offeringSeason: 'Winter', prerequisites: [] },
  { code: 'DMET 305', name: 'Interactive Media Design', creditHours: 4, courseType: 'elective', faculty: 'DMET', recommendedSemester: null, offeringSeason: 'Summer', prerequisites: ['DMET 201'] },
];

const ACCOUNT_DATA = [
  { key: 'admin', fullName: 'Demo Administrator', email: `${SEED_NAMESPACE}.admin@guc.edu.eg`, role: ROLES.ADMINISTRATOR },
  { key: 'coordinator', fullName: 'Demo Coordinator', email: `${SEED_NAMESPACE}.coordinator@guc.edu.eg`, role: ROLES.COORDINATOR },
  { key: 'advisor1', fullName: 'Amina Hassan', email: `${SEED_NAMESPACE}.advisor1@guc.edu.eg`, role: ROLES.ADVISOR },
  { key: 'advisor2', fullName: 'Omar Khaled', email: `${SEED_NAMESPACE}.advisor2@guc.edu.eg`, role: ROLES.ADVISOR },
  { key: 'advisor3', fullName: 'Mariam Samir', email: `${SEED_NAMESPACE}.advisor3@guc.edu.eg`, role: ROLES.ADVISOR },
  ...Array.from({ length: 12 }, (_, index) => {
    const number = index + 1;
    const advising = number <= 9;
    return {
      key: `student${number}`,
      fullName: [
        'Karim Mostafa', 'Nour Ahmed', 'Tarek Ibrahim', 'Salma Adel',
        'Youssef Nabil', 'Laila Hassan', 'Ziad Fathy', 'Farah Samir',
        'Adam Hany', 'Mina George', 'Nada Essam', 'Hana Mahmoud',
      ][index],
      email: `${SEED_NAMESPACE}.student${number}@student.guc.edu.eg`,
      role: advising ? ROLES.ADVISING_STUDENT : ROLES.NORMAL_STUDENT,
      accountStatus: number === 12 ? 'inactive' : 'active',
    };
  }),
];

const TERM_DATA = [
  {
    key: 'winter',
    academicYear: '2026/2027',
    season: 'Winter',
    dates: {
      termStart: new Date('2026-10-01T00:00:00Z'),
      termEnd: new Date('2027-02-10T00:00:00Z'),
      teachingStart: new Date('2026-10-11T00:00:00Z'),
      teachingEnd: new Date('2027-01-20T00:00:00Z'),
      advisingDeadline: new Date('2026-10-20T00:00:00Z'),
      normalSwapDeadline: new Date('2026-10-25T00:00:00Z'),
    },
  },
  {
    key: 'spring',
    academicYear: '2026/2027',
    season: 'Spring',
    dates: {
      termStart: new Date('2027-03-01T00:00:00Z'),
      termEnd: new Date('2027-07-20T00:00:00Z'),
      teachingStart: new Date('2027-03-08T00:00:00Z'),
      teachingEnd: new Date('2027-06-30T00:00:00Z'),
      advisingDeadline: new Date('2027-03-15T00:00:00Z'),
      normalSwapDeadline: new Date('2027-03-20T00:00:00Z'),
    },
  },
];

const accountId = (accounts, key) => accounts.get(key)._id;
const daysAgo = (days) => new Date(Date.now() - days * 24 * 60 * 60 * 1000);

async function upsert(Model, filter, values) {
  const result = await Model.updateOne(
    filter,
    { $set: values },
    { upsert: true, runValidators: true, setDefaultsOnInsert: true },
  );
  return result.upsertedCount;
}

async function seedUsers(passwordHash) {
  const inserted = { User: 0 };
  const accounts = new Map();
  for (const account of ACCOUNT_DATA) {
    const values = {
      fullName: account.fullName,
      email: account.email,
      role: account.role,
      accountStatus: account.accountStatus || 'active',
    };
    const result = await User.updateOne(
      { email: account.email },
      {
        $set: values,
        $setOnInsert: { passwordHash },
      },
      { upsert: true, runValidators: true, setDefaultsOnInsert: true },
    );
    inserted.User += result.upsertedCount;
    accounts.set(account.key, await User.findOne({ email: account.email }).select('+passwordHash'));
  }
  return { accounts, inserted };
}

async function seedProfiles(accounts) {
  const profiles = new Map();
  const inserted = { StudentProfile: 0 };

  for (let index = 0; index < 12; index += 1) {
    const number = index + 1;
    const key = `student${number}`;
    const account = accounts.get(key);
    const advising = number <= 9;
    const advisorKey = advising ? `advisor${((number - 1) % 3) + 1}` : `advisor${((number - 10) % 3) + 1}`;
    const statusPool = advising ? ADVISING_STUDENT_STATUSES : NORMAL_STUDENT_STATUSES;
    const workflowStatus = statusPool[(number - 1) % statusPool.length];
    const pending = number % REQUEST_TYPES.length;
    const values = {
      studentId: `99-${90000 + number}`,
      studentType: advising ? 'Advising' : 'Normal',
      major: number % 2 === 0 ? 'CS' : 'DMET',
      faculty: number % 2 === 0 ? 'CS' : 'DMET',
      currentSemester: ((number - 1) % 10) + 1,
      gpa: Number((2.0 + (number % 18) / 10).toFixed(2)),
      academicStanding: ['Good Standing', 'Academic Warning', 'Probation'][number % 3],
      // Req 14: only advising students have an advisor
      advisor: advising ? accounts.get(advisorKey)._id : null,
      scheduleStatus: SCHEDULE_STATES[(number - 1) % SCHEDULE_STATES.length],
      workflowStatus,
      blockingStep: number % 4 === 0 ? null : `Review step ${((number - 1) % 5) + 1}`,
      workflowUpdatedAt: daysAgo(number * 3),
      advisingReason: advising ? ADVISING_REASONS[(number - 1) % ADVISING_REASONS.length] : null,
      pendingRequestTypes: advising && number % 3 !== 0 ? [REQUEST_TYPES[pending]] : [],
      advisorHistory: advising
        ? [{ advisor: accounts.get(advisorKey)._id, assignedAt: daysAgo(60 + number), removedAt: null }]
        : [],
    };

    const result = await StudentProfile.updateOne(
      { user: account._id },
      { $set: values },
      { upsert: true, runValidators: false, setDefaultsOnInsert: true },
    );
    inserted.StudentProfile += result.upsertedCount;
    profiles.set(key, await StudentProfile.findOne({ user: account._id }));
  }

  return { profiles, inserted };
}

// Courses that exist in the MET/DMET curriculum sheet always use the sheet's data.
const CURRICULUM_BY_CODE = new Map(
  JSON.parse(readFileSync(new URL('../server/src/utils/curriculumData.json', import.meta.url), 'utf8'))
    .map((course) => [toCodeKey(course.code), course]),
);

function courseValues(course) {
  const sheet = CURRICULUM_BY_CODE.get(toCodeKey(course.code));
  if (!sheet) return { ...course, offeringSeasons: [course.offeringSeason] };
  return {
    code: sheet.code,
    name: sheet.name,
    creditHours: sheet.creditHours,
    lectureHours: sheet.lectureHours,
    tutorialHours: sheet.tutorialHours,
    labHours: sheet.labHours,
    courseType: sheet.courseType,
    faculty: sheet.faculty,
    major: sheet.major,
    recommendedSemester: sheet.recommendedSemester,
    offeringSeasons: sheet.offeringSeasons,
    offeringSeason: sheet.offeringSeasons[0],
    prerequisites: sheet.rawPrereqs,
    ...(sheet.additionalCohorts ? { additionalCohorts: sheet.additionalCohorts } : {}),
  };
}

async function seedCourses() {
  const courses = new Map();
  const inserted = { Course: 0 };
  for (const course of COURSE_DATA) {
    const codeKey = toCodeKey(course.code);
    // Insert-only: an existing catalogue course is never overwritten by demo data.
    // Match by codeKey OR code because the unique index lives on `code`, not `codeKey`.
    const filter = { $or: [{ codeKey }, { code: course.code }] };
    const result = await Course.updateOne(
      filter,
      { $setOnInsert: { ...courseValues(course), codeKey } },
      { upsert: true, runValidators: true },
    );
    inserted.Course += result.upsertedCount;
    courses.set(course.code, await Course.findOne(filter));
  }
  return { courses, inserted };
}

async function seedTerms() {
  const terms = new Map();
  const inserted = { AcademicTerm: 0 };
  for (const term of TERM_DATA) {
    const result = await upsert(
      AcademicTerm,
      { academicYear: term.academicYear, season: term.season },
      { academicYear: term.academicYear, season: term.season, dates: term.dates },
    );
    inserted.AcademicTerm += result;
    terms.set(term.key, await AcademicTerm.findOne({
      academicYear: term.academicYear,
      season: term.season,
    }));
  }
  return { terms, inserted };
}

function offeringSlots(courseIndex) {
  const weekday = DAYS[courseIndex % DAYS.length];
  const startHour = 8 + (courseIndex % 5) * 2;
  const startTime = `${String(startHour).padStart(2, '0')}:00`;
  const endTime = `${String(startHour + 1).padStart(2, '0')}:50`;
  return [
    {
      componentType: 'lecture',
      groupNumber: 'L1',
      day: weekday,
      startTime,
      endTime,
      location: `H-${101 + courseIndex}`,
      capacity: 120,
      assignedStudentsCount: 20 + courseIndex,
    },
    {
      componentType: 'tutorial',
      groupNumber: 'T1',
      day: DAYS[(courseIndex + 1) % DAYS.length],
      startTime: `${String(startHour + 1).padStart(2, '0')}:00`,
      endTime: `${String(startHour + 2).padStart(2, '0')}:50`,
      location: `B-${201 + courseIndex}`,
      capacity: 30,
      assignedStudentsCount: 5 + courseIndex,
    },
    {
      componentType: 'lab',
      groupNumber: 'B1',
      day: DAYS[(courseIndex + 2) % DAYS.length],
      startTime: `${String(startHour + 2).padStart(2, '0')}:00`,
      endTime: `${String(startHour + 3).padStart(2, '0')}:50`,
      location: `LAB-${courseIndex + 1}`,
      capacity: 24,
      assignedStudentsCount: courseIndex,
    },
    ...(courseIndex % 2 === 0
      ? [{
          componentType: 'tutorial',
          groupNumber: 'T2',
          day: DAYS[(courseIndex + 3) % DAYS.length],
          startTime,
          endTime,
          location: `B-${301 + courseIndex}`,
          capacity: 30,
          assignedStudentsCount: 0,
        }]
      : []),
  ];
}

async function seedOfferings(accounts, courses, terms) {
  const offerings = new Map();
  const inserted = { CourseOffering: 0 };

  for (let index = 0; index < COURSE_DATA.length; index += 1) {
    const courseData = COURSE_DATA[index];
    const course = courses.get(courseData.code);
    for (const term of terms.values()) {
      const advisor = accounts.get(`advisor${(index % 3) + 1}`);
      // Insert-only: overwriting an existing offering would replace its slots (new slot ids) and
      // orphan every schedule template and processed schedule built on them (Reqs 28-31).
      const result = await CourseOffering.updateOne(
        { course: course._id, term: term._id },
        {
          $setOnInsert: {
            course: course._id,
            term: term._id,
            academicYear: term.academicYear,
            instructors: [advisor._id],
            eligibleGroups: ['CS', 'DMET'],
            published: index % 4 !== 0,
            slots: offeringSlots(index),
          },
        },
        { upsert: true, runValidators: true },
      );
      inserted.CourseOffering += result.upsertedCount;
      offerings.set(`${courseData.code}:${term.season}`, await CourseOffering.findOne({
        course: course._id,
        term: term._id,
      }));
    }
  }

  return { offerings, inserted };
}

async function seedNotifications(accounts) {
  const inserted = { Notification: 0 };
  const samples = [
    { title: 'Schedule published', message: 'Your schedule is ready to review.', category: 'schedule', link: '/schedules', isRead: false },
    { title: 'Advising action required', message: 'Review your advising workflow and pending requests.', category: 'advising', link: '/advising', isRead: false },
    { title: 'Course catalogue updated', message: 'The catalogue includes updated offerings for the upcoming term.', category: 'academic', link: '/catalogue', isRead: true },
    { title: 'Welcome to the schedule portal', message: 'Your demo account is ready to use.', category: 'system', link: '/dashboard', isRead: true },
  ];

  for (const account of accounts.values()) {
    const applicable = account.role === ROLES.ADVISING_STUDENT
      ? samples
      : account.role === ROLES.NORMAL_STUDENT
        ? [samples[0], samples[2], samples[3]]
        : [samples[1], samples[3]];

    for (let index = 0; index < applicable.length; index += 1) {
      const sample = applicable[index];
      const createdAt = daysAgo(index + 1);
      const result = await upsert(
        Notification,
        { recipient: account._id, title: sample.title },
        {
          recipient: account._id,
          ...sample,
          readAt: sample.isRead ? createdAt : null,
          createdAt,
        },
      );
      inserted.Notification += result;
    }
  }
  return inserted;
}

async function seedWallets(accounts) {
  const wallets = new Map();
  const inserted = { Wallet: 0, WalletTransaction: 0 };
  for (let number = 1; number <= 9; number += 1) {
    const student = accounts.get(`student${number}`);
    const balance = [0, 750, 1250, 400][number % 4];
    const result = await upsert(
      Wallet,
      { student: student._id },
      { student: student._id, balance, currency: 'EGP' },
    );
    inserted.Wallet += result;
    const wallet = await Wallet.findOne({ student: student._id });
    wallets.set(`student${number}`, wallet);

    const transactions = [
      {
        key: 'seed-refund',
        type: 'refund_credit',
        amount: 1000,
        relatedRequest: `${SEED_NAMESPACE}-${number}-refund`,
        relatedPayment: null,
        resultingBalance: balance + 1000,
        days: 14,
      },
      {
        key: 'seed-payment',
        type: 'payment_debit',
        amount: 1000,
        relatedRequest: null,
        relatedPayment: `${SEED_NAMESPACE}-${number}-payment`,
        resultingBalance: balance,
        days: 7,
      },
    ];
    for (const transaction of transactions) {
      const transactionResult = await upsert(
        WalletTransaction,
        { wallet: wallet._id, relatedRequest: transaction.relatedRequest, relatedPayment: transaction.relatedPayment },
        {
          wallet: wallet._id,
          student: student._id,
          type: transaction.type,
          amount: transaction.amount,
          currency: 'EGP',
          relatedRequest: transaction.relatedRequest,
          relatedPayment: transaction.relatedPayment,
          resultingBalance: transaction.resultingBalance,
          createdAt: daysAgo(transaction.days),
        },
      );
      inserted.WalletTransaction += transactionResult;
    }
  }
  return { wallets, inserted };
}

async function seedSchedulingPreferences(accounts, profiles, terms) {
  const inserted = { StudentSchedulingPreference: 0, SchedulingPreference: 0 };
  for (let number = 1; number <= 9; number += 1) {
    const account = accounts.get(`student${number}`);
    const profile = profiles.get(`student${number}`);
    const day = DAYS[number % DAYS.length];
    const preferenceValues = {
      preferredSlots: [{
        dayOfWeek: day,
        startTime: number % 2 === 0 ? '08:30' : '10:30',
        endTime: number % 2 === 0 ? '10:20' : '12:20',
        isAvailable: number % 4 !== 0,
        priority: (number % 3) + 1,
      }],
      preferredGroups: [
        { label: `Tutorial group T${(number % 2) + 1}`, priority: 1 },
        { label: `Lab group B${(number % 3) + 1}`, priority: 2 },
      ],
      desiredDaysOff: [{ label: DAYS[(number + 2) % DAYS.length], priority: 1 }],
      notes: number % 2 === 0 ? `Demo preference note ${number}` : '',
      notesPriority: (number % 3) + 1,
      status: number % 3 === 0 ? 'draft' : 'submitted',
    };
    const preferenceResult = await upsert(
      StudentSchedulingPreference,
      { student: account._id },
      { student: account._id, ...preferenceValues },
    );
    inserted.StudentSchedulingPreference += preferenceResult;

    const term = terms.get(number % 2 === 0 ? 'spring' : 'winter');
    const schedulePreferenceResult = await upsert(
      SchedulingPreference,
      { student: profile._id, term: term._id },
      {
        student: profile._id,
        term: term._id,
        preferences: [
          {
            priority: 1,
            preferredDays: [day],
            avoidedDays: [DAYS[(number + 1) % DAYS.length]],
            preferredTimeRanges: [{ start: '08:30', end: '12:30' }],
            avoidedTimeRanges: [{ start: '14:30', end: '17:30' }],
            preferredGroups: [`T${(number % 2) + 1}`],
            desiredDaysOff: [DAYS[(number + 2) % DAYS.length]],
            note: `Priority one preferences for demo student ${number}`,
          },
          {
            priority: 2,
            preferredDays: [DAYS[(number + 2) % DAYS.length]],
            preferredTimeRanges: [{ start: '10:30', end: '14:30' }],
            preferredGroups: [`B${(number % 3) + 1}`],
            desiredDaysOff: [],
            note: 'Alternative selection',
          },
        ],
      },
    );
    inserted.SchedulingPreference += schedulePreferenceResult;
  }
  return inserted;
}

async function seedAcademicRecords(profiles, courses, terms) {
  const inserted = { CourseRecord: 0, CourseAttendance: 0, Schedule: 0 };
  const winter = terms.get('winter');
  const spring = terms.get('spring');
  const courseEntries = [...courses.entries()];

  for (let number = 1; number <= 9; number += 1) {
    const profile = profiles.get(`student${number}`);
    const term = number % 2 === 0 ? spring : winter;
    const selectedCourses = [
      courseEntries[(number - 1) % courseEntries.length],
      courseEntries[(number + 3) % courseEntries.length],
    ];
    const scheduleEntries = [];

    for (let index = 0; index < selectedCourses.length; index += 1) {
      const [, course] = selectedCourses[index];
      const offering = await CourseOffering.findOne({ course: course._id, term: term._id });
      if (!offering) continue;

      scheduleEntries.push({
        courseOffering: offering._id,
        assignedSlots: offering.slots.slice(0, 1 + ((number + index) % offering.slots.length)).map((slot) => slot._id),
      });

      const attemptType = number % 3 === 0 ? 'first-makeup' : 'regular';
      const grade = [42, 58, 73, 88, null][(number + index) % 5];
      const recordResult = await upsert(
        CourseRecord,
        { student: profile._id, course: course._id, term: term._id, attemptType },
        {
          student: profile._id,
          course: course._id,
          term: term._id,
          attemptType,
          gradePercentage: grade,
        },
      );
      inserted.CourseRecord += recordResult;
      const record = await CourseRecord.findOne({
        student: profile._id,
        course: course._id,
        term: term._id,
        attemptType,
      });

      for (let sessionNumber = 1; sessionNumber <= 4; sessionNumber += 1) {
        const attendanceResult = await upsert(
          CourseAttendance,
          { courseRecord: record._id, sessionKey: `${SEED_NAMESPACE}-${sessionNumber}` },
          {
            courseRecord: record._id,
            sessionKey: `${SEED_NAMESPACE}-${sessionNumber}`,
            sessionDate: daysAgo(30 - sessionNumber),
            componentType: ['lecture', 'tutorial', 'lab', 'other'][sessionNumber - 1],
            attended: (number + index + sessionNumber) % 4 !== 0,
          },
        );
        inserted.CourseAttendance += attendanceResult;
      }
    }

    const status = ['draft', 'submitted', 'processed', 'reopened'][number % 4];
    const scheduleResult = await upsert(
      Schedule,
      { student: profile._id, term: term._id },
      { student: profile._id, term: term._id, status, entries: scheduleEntries },
    );
    inserted.Schedule += scheduleResult;
  }

  return inserted;
}

export async function seedDatabase({ dryRun = process.argv.includes('--dry-run') } = {}) {
  if (dryRun) {
    console.log(JSON.stringify({
      dryRun: true,
      accounts: ACCOUNT_DATA.length,
      students: 12,
      courses: COURSE_DATA.length,
      terms: TERM_DATA.length,
      courseOfferings: COURSE_DATA.length * TERM_DATA.length,
      seededCollections: [
        'User',
        'StudentProfile',
        'StudentSearchProfile (derived)',
        'Course',
        'AcademicTerm',
        'CourseOffering',
        'Schedule',
        'StudentSchedulingPreference',
        'SchedulingPreference',
        'CourseRecord',
        'CourseAttendance',
        'Wallet',
        'WalletTransaction',
        'Notification',
      ],
      note: 'OTP records are intentionally excluded because verification tokens are ephemeral.',
    }, null, 2));
    return;
  }

  const inserted = {};
  try {
    await connectDatabase();
    const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);

    const userSeed = await seedUsers(passwordHash);
    Object.assign(inserted, userSeed.inserted);
    const profileSeed = await seedProfiles(userSeed.accounts);
    Object.assign(inserted, profileSeed.inserted);
    // Req 6: statuses are calculated from workflow actions, so the seeded demo statuses are
    // rebuilt as actions (replacing these students' earlier actions) and recalculated.
    await rebuildWorkflowFromStoredStatus([...profileSeed.profiles.values()].map((profile) => profile._id));
    const courseSeed = await seedCourses();
    Object.assign(inserted, courseSeed.inserted);
    const termSeed = await seedTerms();
    Object.assign(inserted, termSeed.inserted);

    const offeringSeed = await seedOfferings(userSeed.accounts, courseSeed.courses, termSeed.terms);
    Object.assign(inserted, offeringSeed.inserted);
    Object.assign(inserted, await seedSchedulingPreferences(
      userSeed.accounts,
      profileSeed.profiles,
      termSeed.terms,
    ));
    Object.assign(inserted, await seedAcademicRecords(
      profileSeed.profiles,
      courseSeed.courses,
      termSeed.terms,
    ));
    Object.assign(inserted, (await seedWallets(userSeed.accounts)).inserted);
    Object.assign(inserted, await seedNotifications(userSeed.accounts));

    await syncAllStudentSearchProfiles();
    console.log('Seed upserts complete. Existing non-seed records were not cleared.');
    console.log(JSON.stringify({ inserted, demoAccounts: ACCOUNT_DATA.map(({ email, role }) => ({ email, role })) }, null, 2));
    console.log(`Demo password for newly created accounts: ${DEMO_PASSWORD}`);
  } finally {
    if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  seedDatabase().catch((error) => {
    console.error('Database seeding failed:', error);
    process.exitCode = 1;
  });
}
