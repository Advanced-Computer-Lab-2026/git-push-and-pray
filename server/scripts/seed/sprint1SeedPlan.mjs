// Sprint 1 seed plan, written by server/scripts/seedSprint1.mjs (npm run seed:fresh).
//
// Every document the seed writes is built here in memory, WITHOUT a database connection, and
// verifySeedPlan() checks it against the rules the app itself enforces (template rules of
// Reqs 28-30, seat capacity, room/instructor clashes of Req 25, workflow transitions of Req 6,
// preference rules of Req 57, schema validation and unique indexes). The seed wipes the
// database only after the plan has passed, so a broken plan never leaves the database empty.
//
// Contents ("entire excel" sheet, last page): 10 advising students, every CS and DMET course
// (first page of the sheet), 10 electives, 5 advisors, 1 coordinator, 1 administrator.
// On top of that, what Sprint 1 needs to be tested end to end: normal students with processed
// standard schedules, published course offerings and schedule templates for the current term,
// past terms with grades/makeups/unattended courses, preferences, wallets, notifications, mails.
import fs from 'node:fs';
import mongoose from 'mongoose';
import { ROLES } from '../../src/constants/roles.js';
import { ACTIONS_TO_REACH, WORKFLOW_ACTIONS } from '../../src/constants/workflow.js';
import AcademicTerm from '../../src/models/AcademicTerm.js';
import Course from '../../src/models/Course.js';
import CourseOffering from '../../src/models/CourseOffering.js';
import Enrollment from '../../src/models/Enrollment.js';
import Mail from '../../src/models/Mail.js';
import Notification from '../../src/models/Notification.js';
import Schedule from '../../src/models/Schedule.js';
import ScheduleTemplate from '../../src/models/ScheduleTemplate.js';
import StandardScheduleGroup from '../../src/models/StandardScheduleGroup.js';
import StudentProfile from '../../src/models/StudentProfile.js';
import StudentSchedule from '../../src/models/StudentSchedule.js';
import User from '../../src/models/User.js';
import CourseAttendance from '../../src/models/view_advisor_failed_unattended_courses_attendance_model.js';
import CourseRecord from '../../src/models/view_advisor_failed_unattended_courses_course_record_model.js';
import SchedulingPreference from '../../src/models/view_advisor_schedule_model.js';
import Wallet from '../../src/models/Wallet.js';
import WalletTransaction from '../../src/models/WalletTransaction.js';
import WorkflowAction from '../../src/models/WorkflowAction.js';
import { toCodeKey } from '../../src/services/courseImportService.js';
import {
  courseFitsCohort,
  groupNumberOf,
  lectureGroupForTutorial,
  slotsOverlap,
} from '../../src/services/scheduleTemplateService.js';
import { parsePreferencePayload } from '../../src/services/studentSchedulingPreferenceService.js';
import { computeWorkflowState } from '../../src/services/workflowStatusService.js';
import { validateRoleDomain } from '../../src/utils/domainValidator.js';
import { isFailingGrade, PASS_PERCENTAGE } from '../../src/utils/transcript.js';

const { ObjectId } = mongoose.Types;
const newId = () => new ObjectId();
const DAY_MS = 24 * 60 * 60 * 1000;

export const SEED_PASSWORD = 'password123';

// ---------------------------------------------------------------------------------------------
// Accounts
// ---------------------------------------------------------------------------------------------

const STAFF = [
  { key: 'admin', fullName: 'Seed Administrator', email: 'seed.admin@guc.edu.eg', role: ROLES.ADMINISTRATOR },
  { key: 'coordinator', fullName: 'Seed Coordinator', email: 'seed.coordinator@guc.edu.eg', role: ROLES.COORDINATOR },
  { key: 'advisor1', fullName: 'Mona Adel', email: 'advisor@guc.edu.eg', role: ROLES.ADVISOR },
  { key: 'advisor2', fullName: 'Karim Fathy', email: 'advisor2@guc.edu.eg', role: ROLES.ADVISOR },
  { key: 'advisor3', fullName: 'Hala Samir', email: 'advisor3@guc.edu.eg', role: ROLES.ADVISOR },
  { key: 'advisor4', fullName: 'Tarek Nabil', email: 'advisor4@guc.edu.eg', role: ROLES.ADVISOR },
  { key: 'advisor5', fullName: 'Rania Mostafa', email: 'advisor5@guc.edu.eg', role: ROLES.ADVISOR },
];

// One advising student per advising workflow status (Req 6). `results` overrides grades of past
// courses: a number is the regular exam percentage (below 50 = F), 'FA' = failed due to absence.
// `courses` is the current-term schedule built by the advisor (Not Started has none).
const ADVISING_STUDENTS = [
  {
    key: 'alice', fullName: 'Alice Mansour', email: 'alice@student.guc.edu.eg', studentId: '62-14210',
    major: 'CS', semester: 5, gpa: 3.85, standing: 'Probation', reason: 'probation', advisor: 'advisor1',
    status: 'Processed',
    results: { 'MATH 301': { regular: 38, firstMakeup: 71 }, 'CSEN 301': { regular: 41, firstMakeup: 35 } },
    courses: ['CSEN 301', 'MATH 501', 'CSEN 501', 'CSEN 605', 'CSEN 502'],
    preferences: [
      { priority: 1, preferredDays: ['Sunday', 'Monday'], desiredDaysOff: ['Thursday'], avoidedTimeRanges: [{ start: '15:45', end: '17:15' }], note: 'I work part-time on Thursdays.' },
      { priority: 2, preferredTimeRanges: [{ start: '08:30', end: '13:30' }], preferredGroups: ['L1'] },
    ],
    wallet: [
      { type: 'refund_credit', amount: 2000, relatedRequest: 'Extra Hours request EH-2025-0141 (refund)', daysAgo: 120 },
      { type: 'payment_debit', amount: 1500, relatedPayment: 'Summer 2025/2026 course fees PAY-2026-0712', daysAgo: 90 },
      { type: 'refund_credit', amount: 750, relatedRequest: 'Slot Change request SC-2026-0033 (refund)', daysAgo: 10 },
    ],
  },
  {
    key: 'omar', fullName: 'Omar Khaled', email: 'omar.khaled@student.guc.edu.eg', studentId: '63-14301',
    major: 'DMET', semester: 3, gpa: 2.6, standing: 'Good Standing', reason: 'transfer from another major/university',
    advisor: null, status: 'Not Started',
  },
  {
    key: 'nour', fullName: 'Nour Ibrahim', email: 'nour.ibrahim@student.guc.edu.eg', studentId: '63-14302',
    major: 'CS', semester: 3, gpa: 4.0, standing: 'Probation', reason: 'probation', advisor: 'advisor2',
    status: 'Draft',
    results: { 'MATH 203': { regular: 33, firstMakeup: 40 } },
    // An incomplete draft (only part of the semester): hidden from the student (Req 31).
    courses: ['ELCT 301', 'CSEN 301', 'PHYSt 301'],
    preferences: [{ priority: 1, avoidedDays: ['Saturday'], desiredDaysOff: ['Saturday'], note: 'Long commute on Saturdays.' }],
  },
  {
    key: 'youssef', fullName: 'Youssef Ali', email: 'youssef.ali@student.guc.edu.eg', studentId: '62-14211',
    major: 'DMET', semester: 5, gpa: 2.9, standing: 'Good Standing', reason: 'more than two failed courses in a season',
    advisor: 'advisor1', status: 'Ready for Student Review',
    results: {
      'MATH 401': { regular: 32 },
      'CSIS 402': { regular: 44, firstMakeup: 39 },
      'COMM 401': { regular: 30, firstMakeup: 45, secondMakeup: 62 },
    },
    courses: ['MATH 501', 'DMET 501', 'CSEN 501', 'CSEN 503', 'CSEN 605', 'DMET 502'],
    preferences: [
      { priority: 1, preferredTimeRanges: [{ start: '10:15', end: '15:15' }] },
      { priority: 2, preferredGroups: ['T2'], desiredDaysOff: ['Wednesday'] },
    ],
    wallet: [],
  },
  {
    key: 'mariam', fullName: 'Mariam Sherif', email: 'mariam.sherif@student.guc.edu.eg', studentId: '61-14105',
    major: 'CS', semester: 7, gpa: 3.2, standing: 'Good Standing', reason: 'unattended courses', advisor: 'advisor3',
    status: 'Change Request Pending', pendingRequestTypes: ['Slot Change'],
    results: { 'CSEN 602': { regular: 'FA' }, 'CSEN 604': { regular: 'FA' } },
    courses: ['CSEN 701', 'DMET 502', 'CSEN 703', 'CSEN 702', 'CSEN 704'],
    preferences: [{ priority: 1, preferredDays: ['Saturday', 'Sunday', 'Monday'], note: 'Morning sessions suit me best.' }],
  },
  {
    key: 'hassan', fullName: 'Hassan Mahmoud', email: 'hassan.mahmoud@student.guc.edu.eg', studentId: '60-14001',
    major: 'CS', semester: 9, gpa: 2.4, standing: 'Good Standing', reason: 'more than two failed courses in a season',
    advisor: 'advisor3', status: 'Pending Approval', pendingRequestTypes: ['Extra Hours', 'Graduation Plan'],
    results: { 'CSEN 702': { regular: 28 }, 'CSEN 703': { regular: 41, firstMakeup: 47 }, 'DMET 502': { regular: 36 } },
    courses: ['CSEN 901', 'CSEN 903', 'CSEN 702', 'CSEN 703', 'DMET 502', 'CSEN 1061'],
    preferences: [{ priority: 1, desiredDaysOff: ['Tuesday'], note: 'Graduation project meetings are on Tuesdays.' }],
    wallet: [
      { type: 'refund_credit', amount: 500, relatedRequest: 'Exit Exam request EX-2025-0007 (refund)', daysAgo: 200 },
      { type: 'payment_debit', amount: 500, relatedPayment: 'Exit Exam fee PAY-2025-0388', daysAgo: 180 },
    ],
  },
  {
    key: 'laila', fullName: 'Laila Fawzy', email: 'laila.fawzy@student.guc.edu.eg', studentId: '61-14106',
    major: 'DMET', semester: 7, gpa: 3.8, standing: 'Probation', reason: 'probation', advisor: 'advisor4',
    status: 'Awaiting Payment Choice', pendingRequestTypes: ['Exit Exam'],
    results: { 'DMET 601': { regular: 45, firstMakeup: 66 }, 'DMET 603': { regular: 39 } },
    courses: ['CSEN 701', 'DMET 702', 'DMET 704', 'DMET 706'],
    wallet: [{ type: 'refund_credit', amount: 3000, relatedRequest: 'Extra Hours request EH-2026-0090 (refund)', daysAgo: 25 }],
  },
  {
    key: 'ziad', fullName: 'Ziad Ramy', email: 'ziad.ramy@student.guc.edu.eg', studentId: '62-14212',
    major: 'DMET', semester: 5, gpa: 2.2, standing: 'Good Standing', reason: 'unattended courses', advisor: 'advisor4',
    status: 'Deferred to Next Installment', inactive: true,
    results: { 'ELCT 401': { regular: 'FA' } },
    courses: ['MATH 501', 'DMET 501', 'CSEN 501', 'CSEN 503', 'DMET 502'],
  },
  {
    key: 'farida', fullName: 'Farida Nasser', email: 'farida.nasser@student.guc.edu.eg', studentId: '60-14002',
    major: 'DMET', semester: 9, gpa: 1.9, standing: 'Good Standing', reason: 'more than two failed courses in a season',
    advisor: 'advisor5', status: 'Ready to Process', pendingRequestTypes: ['Mandatory Course Removal'],
    results: { 'DMET 702': { regular: 33 }, 'DMET 703': { regular: 40, firstMakeup: 42 }, 'DMET 704': { regular: 29 } },
    // An earlier, approved mandatory-course removal: DMET 704 is not a mandatory candidate (Req 61).
    approvedRemovals: ['DMET 704'],
    courses: ['DMET 901', 'DMET 904', 'DMET 702', 'DMET 703', 'DMET 1063'],
    wallet: [
      { type: 'refund_credit', amount: 1200, relatedRequest: 'Mandatory Course Removal request MR-2026-0015 (refund)', daysAgo: 60 },
      { type: 'payment_debit', amount: 800, relatedPayment: 'Winter 2026/2027 extra hours PAY-2026-1044', daysAgo: 8 },
    ],
  },
  {
    key: 'jana', fullName: 'Jana Hesham', email: 'jana.hesham@student.guc.edu.eg', studentId: '63-14303',
    major: 'CS', semester: 3, gpa: 3.1, standing: 'Good Standing', reason: 'undeclared CS or DMET major',
    // Req 14: reassigned from advisor5 to advisor2; the history keeps both.
    advisor: 'advisor2', previousAdvisor: 'advisor5', status: 'Reopened',
    results: { 'PHYS 202': { regular: 'FA' } },
    courses: ['MATH 301', 'PHYSp 301', 'ELCT 301', 'CSEN 301'],
  },
];

// Normal students (Reqs 30-34, 49). `group` is the standard schedule group (null = not assigned yet).
const NORMAL_STUDENTS = [
  { fullName: 'Seif Ashraf', studentId: '64-10001', major: 'CS', semester: 1, gpa: 1.7, group: 1 },
  { fullName: 'Hana Mostafa', studentId: '64-10002', major: 'CS', semester: 1, gpa: 2.3, group: 2 },
  { fullName: 'Adam Tarek', studentId: '64-10003', major: 'CS', semester: 1, gpa: 2.9, group: 1, status: 'Swap Request Open' },
  { fullName: 'Rana Adel', studentId: '64-10004', major: 'CS', semester: 1, gpa: 1.5, group: null },
  { fullName: 'Yara Hossam', studentId: '64-10011', major: 'DMET', semester: 1, gpa: 1.2, group: 1 },
  { fullName: 'Ali Shawky', studentId: '64-10012', major: 'DMET', semester: 1, gpa: 2.6, group: 3 },
  { fullName: 'Nadine Samy', studentId: '64-10013', major: 'DMET', semester: 1, gpa: 2.0, group: 2, status: 'Swap Withdrawn' },
  { fullName: 'Kareem Osama', studentId: '63-10021', major: 'CS', semester: 3, gpa: 2.2, group: 1 },
  { fullName: 'Lina Magdy', studentId: '63-10022', major: 'CS', semester: 3, gpa: 1.9, group: 2, status: 'Swap Completed' },
  { fullName: 'Rawan Atef', studentId: '63-10023', major: 'CS', semester: 3, gpa: 3.4, group: null, inactive: true },
  { fullName: 'Tamer Hosny', studentId: '63-10031', major: 'DMET', semester: 3, gpa: 2.4, group: 1 },
  { fullName: 'Sara Lotfy', studentId: '63-10032', major: 'DMET', semester: 3, gpa: 1.6, group: 2 },
  { fullName: 'Malak Hany', email: 'normal@student.guc.edu.eg', studentId: '62-10041', major: 'CS', semester: 5, gpa: 1.8, group: 1 },
  { fullName: 'Hamza Walid', studentId: '62-10042', major: 'CS', semester: 5, gpa: 2.5, group: 1 },
  { fullName: 'Dina Ehab', studentId: '62-10043', major: 'CS', semester: 5, gpa: 1.4, group: 2 },
  { fullName: 'Yassin Reda', studentId: '62-10044', major: 'CS', semester: 5, gpa: 3.1, group: 3, status: 'Swap Expired' },
  { fullName: 'Mohamed Saad', studentId: '62-10045', major: 'CS', semester: 5, gpa: 2.7, group: null },
  { fullName: 'Nada Fares', studentId: '62-10051', major: 'DMET', semester: 5, gpa: 2.1, group: 1 },
  { fullName: 'Fady Nabil', studentId: '62-10052', major: 'DMET', semester: 5, gpa: 1.3, group: 2 },
  // Deactivated after being assigned: the schedule and history stay (Req 10).
  { fullName: 'Aya Kamal', studentId: '62-10053', major: 'DMET', semester: 5, gpa: 2.8, group: 3, inactive: true },
  { fullName: 'Omar Fouad', studentId: '61-10061', major: 'CS', semester: 7, gpa: 2.0, group: 1 },
  { fullName: 'Salma Ehab', studentId: '61-10062', major: 'CS', semester: 7, gpa: 1.1, group: 2 },
  { fullName: 'Mariam Adel', studentId: '61-10071', major: 'DMET', semester: 7, gpa: 2.3, group: 1 },
  { fullName: 'Youssef Hany', studentId: '61-10072', major: 'DMET', semester: 7, gpa: 1.7, group: 2 },
  { fullName: 'Ahmed Samir', studentId: '60-10081', major: 'CS', semester: 9, gpa: 2.6, group: 1 },
  { fullName: 'Habiba Tamer', studentId: '60-10091', major: 'DMET', semester: 9, gpa: 1.9, group: 1 },
];

// ---------------------------------------------------------------------------------------------
// Courses: every course of the MET/DMET curriculum sheet (first page) plus 10 electives
// ---------------------------------------------------------------------------------------------

// The first page of the sheet, used to check curriculumData.json still covers it:
// code -> [semester, lecture hours, tutorial hours, lab hours] (language courses: semester only).
const SHEET_COURSES = {
  'CSEN 102': [1, 2, 2, 2], 'MATH 103': [1, 4, 4, 0], 'CHEMp 102': [1, 0, 0, 2], 'CHEMt 102': [1, 2, 2, 0],
  'PHYS 101': [1, 3, 2, 0], 'EDPT 201': [1, 1, 2, 0],
  'MATH 203': [2, 4, 4, 0], 'PHYS 202': [2, 3, 2, 0], 'CSEN 202': [2, 2, 2, 2], 'ENGD 301': [2, 1, 2, 0],
  'ELCT 201': [2, 2, 2, 0],
  'MATH 301': [3, 4, 4, 0], 'PHYSp 301': [3, 0, 0, 2], 'PHYSt 301': [3, 3, 2, 0], 'ELCT 301': [3, 2, 2, 2],
  'CSEN 301': [3, 2, 2, 2],
  'MATH 401': [4, 2, 2, 0], 'CSEN 403': [4, 2, 2, 0], 'CSIS 402': [4, 2, 2, 0], 'CSEN 401': [4, 2, 0, 2],
  'ELCT 401': [4, 2, 2, 2], 'COMM 401': [4, 2, 2, 2],
  'MATH 501': [5, 2, 2, 0], 'DMET 501': [5, 2, 2, 0], 'CSEN 501': [5, 2, 2, 2], 'CSEN 503': [5, 2, 2, 0],
  'CSEN 605': [5, 2, 2, 0], 'CSEN 502': [5, 4, 2, 0], 'DMET 502': [5, 2, 2, 2],
  'CSEN 601': [6, 2, 2, 2], 'CSEN 602': [6, 2, 2, 0], 'MNGT 601': [6, 2, 0, 0], 'DMET 602': [6, 2, 0, 2],
  'CSEN 603': [6, 2, 0, 2], 'CSEN 604': [6, 2, 0, 2], 'DMET 601': [6, 2, 0, 2], 'DMET 603': [6, 2, 2, 0],
  'CSEN 701': [7, 3, 2, 0], 'CSEN 703': [7, 2, 2, 0], 'CSEN 702': [7, 3, 2, 0], 'CSEN 704': [7, 0, 0, 4],
  'DMET 702': [7, 3, 2, 2], 'DMET 703': [7, 2, 2, 0], 'DMET 704': [7, 2, 2, 0], 'DMET 706': [7, 0, 0, 4],
  'DMET 901': [9, 2, 2, 0], 'CSEN 901': [9, 2, 2, 0], 'CSEN 903': [9, 0, 0, 4], 'DMET 902': [9, 2, 2, 0],
  'DMET 904': [9, 0, 0, 4],
  'HUMA 1001': [10, 2, 2, 0], 'CSEN 1001': [10, 2, 2, 0], 'CSEN 1002': [10, 0, 0, 4], 'CSEN 1003': [10, 2, 2, 0],
  'DMET 1001': [10, 2, 2, 0], 'DMET 1002': [10, 0, 0, 4], 'DMET 1003': [10, 2, 2, 0],
  'AS 102': [null], 'SM 101': [null], 'CPS 402': [null], 'RPW 401': [null],
  'DE 101': [null], 'DE 202': [null], 'DE 303': [null], 'DE 404': [null],
};

const LANGUAGE_PREFIXES = ['AS', 'SM', 'CPS', 'RPW', 'DE'];
const isLanguageCourse = (code) => LANGUAGE_PREFIXES.includes(String(code).split(' ')[0]);

const ELECTIVES = [
  { code: 'CSEN 1061', name: 'Machine Learning', major: 'CS', prerequisites: ['MATH 401', 'CSEN 301'] },
  { code: 'CSEN 1062', name: 'Natural Language Processing', major: 'CS', prerequisites: ['CSEN 901'] },
  { code: 'CSEN 1063', name: 'Cloud Computing', major: 'CS', prerequisites: ['CSEN 602'] },
  { code: 'CSEN 1064', name: 'Software Testing', major: 'CS', prerequisites: ['CSEN 603'] },
  { code: 'CSEN 1065', name: 'Distributed Systems', major: 'CS', prerequisites: ['CSEN 503', 'CSEN 602'] },
  { code: 'DMET 1061', name: 'Game Development', major: 'DMET', prerequisites: ['DMET 502'] },
  { code: 'DMET 1062', name: 'Augmented and Virtual Reality', major: 'DMET', prerequisites: ['DMET 702'] },
  { code: 'DMET 1063', name: 'Human Computer Interaction', major: 'DMET', prerequisites: ['DMET 601'] },
  { code: 'DMET 1064', name: 'Medical Image Analysis', major: 'DMET', prerequisites: ['DMET 603'] },
  { code: 'DMET 1065', name: '3D Modeling and Rendering', major: 'DMET', prerequisites: ['DMET 502'] },
];

// ---------------------------------------------------------------------------------------------
// Current-term timetable
// ---------------------------------------------------------------------------------------------

// Winter cohorts (odd semesters). `groups` = standard schedule groups = lecture groups.
const COHORTS = [
  // CS semester 1 group 3 is left unpublished so the Coordinator can publish it (Req 29).
  { major: 'CS', semester: 1, groups: 3, unpublishedGroups: [3] },
  { major: 'DMET', semester: 1, groups: 3 },
  { major: 'CS', semester: 3, groups: 2 },
  { major: 'DMET', semester: 3, groups: 2 },
  { major: 'CS', semester: 5, groups: 3 },
  { major: 'DMET', semester: 5, groups: 3 },
  { major: 'CS', semester: 7, groups: 2 },
  { major: 'DMET', semester: 7, groups: 2 },
  { major: 'CS', semester: 9, groups: 1, electives: ['CSEN 1061', 'CSEN 1063'] },
  { major: 'DMET', semester: 9, groups: 1, electives: ['DMET 1061', 'DMET 1063'] },
];

// Offered this term but in no template: free to delete (Req 26) or to publish (Req 27).
const EXTRA_OFFERINGS = [
  { code: 'CSEN 1064', placeWith: 'CS 9', published: true },
  { code: 'DMET 1062', placeWith: 'DMET 9', published: false },
];

const DAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday'];
const PERIODS = [['08:30', '10:00'], ['10:15', '11:45'], ['12:00', '13:30'], ['13:45', '15:15'], ['15:45', '17:15']];
// Each study group keeps one day off (Req 31 shows days off).
const DAY_OFF_BY_GROUP = { 1: 'Thursday', 2: 'Saturday', 3: 'Monday' };
const CAPACITY = { lecture: 250, tutorial: 30, lab: 25 };
const ROOMS = {
  lecture: Array.from({ length: 24 }, (_, index) => `H${index + 1}`),
  tutorial: Array.from({ length: 48 }, (_, index) => `C7.${201 + index}`),
  lab: Array.from({ length: 24 }, (_, index) => `C6.${101 + index}`),
};
// Tutorial and lab group numbers: lecture group g has tutorial/lab (g-1)*2+1 for CS and (g-1)*2+2
// for DMET, so a course shared by both majors keeps the Req 28 rule "tutorial groups split over the
// lecture groups in ascending order" (T1,T2 -> L1; T3,T4 -> L2; ...).
const MAJOR_SECTION = { CS: 1, DMET: 2 };
const sectionNumber = (major, group) => (group - 1) * 2 + MAJOR_SECTION[major];
const sessionsFor = (hours) => Math.ceil((Number(hours) || 0) / 2); // 2 hours = 1 session

// ---------------------------------------------------------------------------------------------
// Workflow (Req 6): who performs each action
// ---------------------------------------------------------------------------------------------

const ACTION_ACTOR = {
  schedule_assigned: 'coordinator',
  swap_requested: 'student', swap_completed: 'student', swap_withdrawn: 'student', swap_expired: 'student',
  draft_started: 'advisor', draft_ready_for_review: 'advisor', change_requested: 'student',
  submitted_for_approval: 'advisor', approved_awaiting_payment: 'coordinator', payment_deferred: 'student',
  ready_to_process: 'coordinator', processed: 'coordinator', reopened: 'advisor',
};

// What the advising student's own schedule copy is marked as. After an Advisor marks a complete
// draft Ready for Student Review the student keeps seeing it (Req 31); Draft stays hidden.
const ADVISING_SCHEDULE_STATUS = {
  Draft: 'Draft',
  'Ready for Student Review': 'Ready for Student Review',
  'Change Request Pending': 'Ready for Student Review',
  'Pending Approval': 'Ready for Student Review',
  'Awaiting Payment Choice': 'Ready for Student Review',
  'Deferred to Next Installment': 'Ready for Student Review',
  'Ready to Process': 'Ready for Student Review',
  Processed: 'Processed',
  Reopened: 'Processed',
};
const STUDENT_VISIBLE = ['Ready for Student Review', 'Processed'];

const GOOD_GRADES = ['A', 'B+', 'A-', 'B', 'B-', 'C+', 'A', 'B'];
const WEAK_GRADES = ['C', 'C-', 'D', 'C+', 'D+', 'C', 'B-', 'D'];

// ---------------------------------------------------------------------------------------------
// Plan
// ---------------------------------------------------------------------------------------------

const termLabel = (term) => `${term.season} ${term.academicYear}`;
const yearLabel = (startYear) => `${startYear}/${startYear + 1}`;
const cohortKey = (major, semester) => `${major} ${semester}`;

function pastTermDates(season, startYear) {
  const date = (year, month, day) => new Date(Date.UTC(year, month - 1, day));
  const next = startYear + 1;
  if (season === 'Winter') {
    return {
      termStart: date(startYear, 9, 20), teachingStart: date(startYear, 9, 27), normalSwapDeadline: date(startYear, 10, 4),
      advisingDeadline: date(startYear, 10, 5), teachingEnd: date(next, 1, 10), termEnd: date(next, 1, 31),
    };
  }
  if (season === 'Spring') {
    return {
      termStart: date(next, 2, 7), teachingStart: date(next, 2, 14), normalSwapDeadline: date(next, 2, 21),
      advisingDeadline: date(next, 2, 22), teachingEnd: date(next, 6, 10), termEnd: date(next, 6, 30),
    };
  }
  return {
    termStart: date(next, 7, 10), teachingStart: date(next, 7, 12), normalSwapDeadline: date(next, 7, 14),
    advisingDeadline: date(next, 7, 15), teachingEnd: date(next, 8, 25), termEnd: date(next, 8, 31),
  };
}

/**
 * Builds every seed document in memory. Nothing here touches the database.
 * @param {object} options
 * @param {string} options.passwordHash - bcrypt hash of SEED_PASSWORD, shared by every account
 * @param {Date} [options.now] - the seed time; the current term's dates are relative to it
 */
export function buildSeedPlan({ passwordHash, now = new Date() }) {
  if (!passwordHash) throw new Error('buildSeedPlan needs the password hash.');
  const at = (days) => new Date(now.getTime() + days * DAY_MS);
  const daysAgo = (days) => at(-days);

  // --- Terms ------------------------------------------------------------------------------------
  // The current term always contains the seed time and its advising and swap deadlines are still
  // open, whenever the seed is run (Reqs 16, 31, 34, 57).
  const currentTerm = {
    _id: newId(), academicYear: '2026/2027', season: 'Winter', status: 'Active',
    dates: {
      termStart: at(-21), teachingStart: at(-14), normalSwapDeadline: at(14),
      advisingDeadline: at(21), teachingEnd: at(84), termEnd: at(105),
    },
    createdAt: daysAgo(60),
  };
  const upcomingTerm = {
    _id: newId(), academicYear: '2026/2027', season: 'Spring', status: 'Upcoming',
    dates: {
      termStart: at(119), teachingStart: at(126), normalSwapDeadline: at(133),
      advisingDeadline: at(140), teachingEnd: at(217), termEnd: at(238),
    },
    createdAt: daysAgo(30),
  };
  const pastTerms = new Map(); // "Season startYear" -> term
  for (const startYear of [2022, 2023, 2024, 2025]) {
    for (const season of ['Winter', 'Spring', 'Summer']) {
      pastTerms.set(`${season} ${startYear}`, {
        _id: newId(), academicYear: yearLabel(startYear), season, status: 'Completed',
        dates: pastTermDates(season, startYear), createdAt: pastTermDates(season, startYear).termStart,
      });
    }
  }
  const termSnapshot = { academicYear: currentTerm.academicYear, season: currentTerm.season };
  // Semester k of a student now in semester s (odd, Winter) was taken (s-1-k) regular terms ago:
  // 0 = Spring 2025/2026, 1 = Winter 2025/2026, 2 = Spring 2024/2025, ...
  const termForSemester = (currentSemester, semester) => {
    const back = currentSemester - 1 - semester;
    const startYear = 2025 - Math.floor(back / 2);
    return pastTerms.get(`${back % 2 === 0 ? 'Spring' : 'Winter'} ${startYear}`);
  };
  const summerAfter = (springTerm) => pastTerms.get(`Summer ${Number(springTerm.academicYear.slice(0, 4))}`);

  // --- Users ------------------------------------------------------------------------------------
  const users = [];
  const accounts = {};
  const addUser = ({ key, fullName, email, role, inactive = false, createdAt }) => {
    const user = {
      _id: newId(), fullName, email, role, passwordHash,
      accountStatus: inactive ? 'inactive' : 'active', advisingStatus: 'active',
      advisor: null, advisorEmail: null, createdAt,
    };
    users.push(user);
    if (key) accounts[key] = user;
    return user;
  };
  for (const member of STAFF) addUser({ ...member, createdAt: daysAgo(400) });
  const advisors = STAFF.filter((member) => member.role === ROLES.ADVISOR).map((member) => accounts[member.key]);
  const coordinator = accounts.coordinator;

  // --- Courses ----------------------------------------------------------------------------------
  const curriculum = JSON.parse(
    fs.readFileSync(new URL('../../src/utils/curriculumData.json', import.meta.url), 'utf8'),
  );
  const courses = [];
  const courseByCode = new Map();
  const addCourse = (values) => {
    const course = {
      _id: newId(),
      codeKey: toCodeKey(values.code),
      offeringSeason: values.offeringSeasons[0],
      createdAt: daysAgo(400),
      ...values,
    };
    courses.push(course);
    courseByCode.set(course.code, course);
    return course;
  };
  for (const entry of curriculum) {
    addCourse({
      code: entry.code,
      name: entry.name,
      creditHours: entry.creditHours,
      lectureHours: entry.lectureHours,
      tutorialHours: entry.tutorialHours,
      labHours: entry.labHours,
      courseType: entry.courseType,
      faculty: entry.faculty,
      major: entry.major,
      recommendedSemester: entry.recommendedSemester,
      offeringSeasons: entry.offeringSeasons,
      prerequisites: (entry.rawPrereqs || []).map((code) => String(code).trim().replace(/\s+/g, ' ')),
      ...(entry.additionalCohorts ? { additionalCohorts: entry.additionalCohorts } : {}),
      description: `${entry.major === 'All' ? 'MET' : entry.major} ${entry.courseType} course, semester ${entry.recommendedSemester} of the MET/DMET curriculum.`,
    });
  }
  for (const elective of ELECTIVES) {
    addCourse({
      code: elective.code, name: elective.name, creditHours: 4, lectureHours: 2, tutorialHours: 2, labHours: 0,
      courseType: 'elective', faculty: 'MET', major: elective.major, recommendedSemester: null,
      offeringSeasons: ['Winter', 'Spring'], prerequisites: elective.prerequisites,
      description: `${elective.major} elective (Elective I / Elective II of semesters 9 and 10).`,
    });
  }
  const course = (code) => {
    const found = courseByCode.get(code);
    if (!found) throw new Error(`Course ${code} is not in the catalogue.`);
    return found;
  };
  // Courses the sheet places in semester `semester` of `major` (language courses are separate).
  const semesterCourses = (major, semester) => curriculum
    .filter((entry) => !isLanguageCourse(entry.code))
    .filter((entry) => (entry.recommendedSemester === semester && [major, 'All'].includes(entry.major))
      || (entry.additionalCohorts || []).some((cohort) => cohort.major === major && cohort.semester === semester))
    .map((entry) => course(entry.code));
  const languageCourses = curriculum
    .filter((entry) => isLanguageCourse(entry.code))
    .sort((a, b) => a.recommendedSemester - b.recommendedSemester || a.code.localeCompare(b.code))
    .map((entry) => course(entry.code));

  // --- Offerings and their slots ------------------------------------------------------------------
  const cohortByKey = new Map(COHORTS.map((cohort) => [cohortKey(cohort.major, cohort.semester), cohort]));
  const offeringPlans = new Map(); // code -> { course, cohorts, published }
  for (const cohort of COHORTS) {
    const codes = [
      ...semesterCourses(cohort.major, cohort.semester).map((entry) => entry.code),
      ...(cohort.electives || []),
    ];
    cohort.codes = codes;
    for (const code of codes) {
      if (!offeringPlans.has(code)) offeringPlans.set(code, { course: course(code), cohorts: [], published: true });
      offeringPlans.get(code).cohorts.push(cohort);
    }
  }
  for (const extra of EXTRA_OFFERINGS) {
    offeringPlans.set(extra.code, { course: course(extra.code), cohorts: [cohortByKey.get(extra.placeWith)], published: extra.published });
  }

  // Greedy timetable: every session gets a period where all study groups attending it are free
  // and a room that is free, so no study group has a clash and no room is double-booked.
  const busy = new Set();
  const roomsTaken = new Set();
  const track = (cohort, group) => `${cohort.major} ${cohort.semester} g${group}`;
  // Each semester starts filling at a different period, so courses of different semesters overlap
  // less and advising students can retake a course of another semester without a clash.
  const placeSessions = ({ type, groupNumber, group, tracks, sessions, code, firstPeriod }) => {
    const periodOrder = PERIODS.map((_, index) => (firstPeriod + index) % PERIODS.length);
    const positions = periodOrder.flatMap((period) => DAYS
      .filter((day) => day !== DAY_OFF_BY_GROUP[group])
      .map((day) => ({ day, period })));
    const placed = [];
    for (let session = 0; session < sessions; session += 1) {
      const candidates = positions
        .map((position) => ({
          ...position,
          room: ROOMS[type].find((room) => !roomsTaken.has(`${room}|${position.day}|${position.period}`)),
        }))
        .filter(({ day, period, room }) => room
          && tracks.every((name) => !busy.has(`${name}|${day}|${period}`)));
      // Sessions of one group meet on different days when possible.
      const chosen = candidates.find(({ day }) => !placed.some((slot) => slot.day === day)) || candidates[0];
      if (!chosen) throw new Error(`No free period left for ${code} ${groupNumber}.`);
      roomsTaken.add(`${chosen.room}|${chosen.day}|${chosen.period}`);
      tracks.forEach((name) => busy.add(`${name}|${chosen.day}|${chosen.period}`));
      placed.push(chosen);
    }
    return placed.map(({ day, period, room }) => ({
      _id: newId(), componentType: type, groupNumber, day,
      startTime: PERIODS[period][0], endTime: PERIODS[period][1],
      location: room, capacity: CAPACITY[type], assignedStudentsCount: 0,
    }));
  };

  const offerings = [];
  const offeringByCode = new Map();
  for (const [code, plan] of offeringPlans) {
    const majors = plan.cohorts.map((cohort) => cohort.major);
    if (new Set(majors).size !== majors.length) throw new Error(`${code} is shared by two cohorts of one major.`);
    const groups = Math.max(...plan.cohorts.map((cohort) => cohort.groups));
    const sections = [...plan.cohorts].sort((a, b) => MAJOR_SECTION[a.major] - MAJOR_SECTION[b.major]);
    // Semesters 1,3,5,7,9 start at periods 0,2,4,1,3: neighbouring semesters are two periods apart.
    const firstPeriod = (Math.floor((Math.min(...plan.cohorts.map((cohort) => cohort.semester)) - 1) / 2) * 2) % PERIODS.length;
    const slots = [];
    for (let group = 1; group <= groups; group += 1) {
      slots.push(...placeSessions({
        type: 'lecture', groupNumber: `L${group}`, group, code, firstPeriod,
        tracks: plan.cohorts.map((cohort) => track(cohort, group)),
        sessions: sessionsFor(plan.course.lectureHours),
      }));
    }
    for (const [type, hours, prefix] of [['tutorial', plan.course.tutorialHours, 'T'], ['lab', plan.course.labHours, 'Lab']]) {
      for (let group = 1; group <= groups; group += 1) {
        for (const cohort of sections) {
          slots.push(...placeSessions({
            type, groupNumber: `${prefix}${sectionNumber(cohort.major, group)}`, group, code, firstPeriod,
            tracks: [track(cohort, group)], sessions: sessionsFor(hours),
          }));
        }
      }
    }
    const offering = {
      _id: newId(), course: plan.course._id, term: currentTerm._id, academicYear: currentTerm.academicYear,
      instructors: [], eligibleGroups: plan.cohorts.map((cohort) => cohortKey(cohort.major, cohort.semester)),
      published: plan.published, slots, createdAt: daysAgo(45),
    };
    offerings.push(offering);
    offeringByCode.set(code, offering);
  }

  // One instructor (an advisor) per offering when it has no overlapping slot with another offering
  // that instructor teaches, so updating any offering never hits an instructor clash (Req 25).
  const teaching = new Map(advisors.map((advisor) => [String(advisor._id), []]));
  offerings.forEach((offering, index) => {
    for (let attempt = 0; attempt < advisors.length; attempt += 1) {
      const advisor = advisors[(index + attempt) % advisors.length];
      const taught = teaching.get(String(advisor._id));
      const clash = taught.some((other) => other.slots.some((slot) => offering.slots.some((own) => slotsOverlap(slot, own))));
      if (!clash) {
        offering.instructors = [advisor._id];
        taught.push(offering);
        return;
      }
    }
  });
  const userById = new Map(users.map((user) => [String(user._id), user]));
  const instructorNames = (offering) => offering.instructors
    .map((instructorId) => userById.get(String(instructorId))?.fullName).filter(Boolean).join(', ');
  const offeringById = new Map(offerings.map((offering) => [String(offering._id), offering]));
  const courseById = new Map(courses.map((entry) => [String(entry._id), entry]));

  // Same shape as scheduleTemplateService's scheduledCoursesFor (what students see).
  const scheduledCourses = (entries) => entries.map((entry) => {
    const offering = offeringById.get(String(entry.offering));
    const offered = courseById.get(String(offering.course));
    const chosen = new Set(entry.slots.map(String));
    const instructor = instructorNames(offering);
    return {
      courseCode: offered.code,
      courseName: offered.name,
      creditHours: offered.creditHours ?? 0,
      slots: offering.slots.filter((slot) => chosen.has(String(slot._id))).map((slot) => ({
        type: slot.componentType, groupNumber: slot.groupNumber, day: slot.day, startTime: slot.startTime,
        endTime: slot.endTime, room: slot.location, instructor,
      })),
    };
  });

  // --- Standard schedule templates (Reqs 28-30, 34) ------------------------------------------------
  const templates = [];
  const standardGroups = [];
  const templateByKey = new Map();
  for (const cohort of COHORTS) {
    for (let group = 1; group <= cohort.groups; group += 1) {
      const section = sectionNumber(cohort.major, group);
      const wanted = new Set([`L${group}`, `T${section}`, `Lab${section}`]);
      const entries = cohort.codes.map((code) => {
        const offering = offeringByCode.get(code);
        return { offering: offering._id, slots: offering.slots.filter((slot) => wanted.has(slot.groupNumber)).map((slot) => slot._id) };
      });
      const published = !(cohort.unpublishedGroups || []).includes(group);
      const template = {
        _id: newId(), term: currentTerm._id, major: cohort.major, semester: cohort.semester, groupNumber: group,
        courses: entries, published, createdBy: coordinator._id, createdAt: daysAgo(30),
      };
      templates.push(template);
      templateByKey.set(`${cohort.major} ${cohort.semester} ${group}`, template);
      standardGroups.push({
        _id: newId(), term: termSnapshot, major: cohort.major, semester: cohort.semester,
        groupNumber: String(group), published, courses: scheduledCourses(entries), createdAt: daysAgo(30),
      });
    }
  }

  // --- Students -----------------------------------------------------------------------------------
  const profiles = [];
  const schedules = [];
  const studentSchedules = [];
  const workflowActions = [];
  const enrollments = [];
  const courseRecords = [];
  const attendance = [];
  const preferences = [];
  const wallets = [];
  const walletTransactions = [];
  const notifications = [];
  const expected = []; // what verifySeedPlan checks about each student

  const recordActions = (profile, user, status, studentType, advisor) => {
    const path = ACTIONS_TO_REACH[studentType][status] || [];
    const actors = { coordinator: coordinator._id, student: user._id, advisor: advisor?._id ?? coordinator._id };
    const actions = path.map((action, index) => ({
      _id: newId(), studentProfile: profile._id, term: currentTerm._id, action,
      actor: actors[ACTION_ACTOR[action]], source: 'system',
      occurredAt: daysAgo(12 - index * 1.5), createdAt: daysAgo(12 - index * 1.5),
    }));
    workflowActions.push(...actions);
    const state = computeWorkflowState({ role: user.role, actions, term: currentTerm, now });
    profile.workflowStatus = state.workflowStatus;
    profile.blockingStep = state.blockingStep;
    profile.scheduleStatus = state.workflowStatus || 'Not Started';
    if (state.workflowUpdatedAt) profile.workflowUpdatedAt = state.workflowUpdatedAt;
    return state;
  };
  const addProfile = (user, student, studentType, advisor) => {
    const profile = {
      _id: newId(), user: user._id, studentId: student.studentId, studentType, faculty: 'MET',
      major: student.major, currentSemester: student.semester, gpa: student.gpa,
      academicStanding: student.standing || 'Good Standing', advisor: advisor?._id ?? null,
      advisorHistory: [], pendingRequestTypes: student.pendingRequestTypes || [], createdAt: daysAgo(300),
    };
    if (student.reason) profile.advisingReason = student.reason;
    profiles.push(profile);
    return profile;
  };
  const addNotification = (user, { title, message, category, link, read, days }) => {
    notifications.push({
      _id: newId(), recipient: user._id, title, message, category, link,
      isRead: read, readAt: read ? daysAgo(days - 1) : null, createdAt: daysAgo(days),
    });
  };
  const nameToEmail = (fullName) => `${fullName.toLowerCase().replace(/\s+/g, '.')}@student.guc.edu.eg`;

  // Normal students: the Req 30 assignment (Schedule), the student's processed copy (StudentSchedule)
  // and the Req 6 workflow actions, exactly as assignStudent() writes them.
  for (const student of NORMAL_STUDENTS) {
    const user = addUser({
      fullName: student.fullName, email: student.email || nameToEmail(student.fullName),
      role: ROLES.NORMAL_STUDENT, inactive: student.inactive, createdAt: daysAgo(300),
    });
    if (student.email) accounts.normal = user;
    const profile = addProfile(user, student, 'Normal Student', null);
    let template = null;
    if (student.group) {
      template = templateByKey.get(`${student.major} ${student.semester} ${student.group}`);
      if (!template) throw new Error(`No template for ${student.studentId}.`);
      schedules.push({
        _id: newId(), student: profile._id, term: currentTerm._id, template: template._id, status: 'processed',
        entries: template.courses.map((entry) => ({ courseOffering: entry.offering, assignedSlots: entry.slots })),
        createdAt: daysAgo(12),
      });
      studentSchedules.push({
        _id: newId(), student: user._id, studentProfile: profile._id, term: termSnapshot, termId: currentTerm._id,
        template: template._id, groupNumber: String(template.groupNumber), status: 'Processed',
        courses: scheduledCourses(template.courses), createdAt: daysAgo(12),
      });
    }
    const status = student.group ? student.status || 'Schedule Assigned' : null;
    const state = recordActions(profile, user, status, 'normal', null);
    expected.push({ type: 'normal', student, user, profile, template, status });
    addNotification(user, { title: 'Welcome to the GUC scheduling system', message: 'Your account is ready. You can review your profile and your schedule here.', category: 'system', link: '/profile', read: true, days: 20 });
    if (template) {
      addNotification(user, { title: 'Your schedule is ready', message: `You are in ${student.major} semester ${student.semester} group ${template.groupNumber} for ${termLabel(currentTerm)}.`, category: 'schedule', link: '/my-schedule', read: false, days: 12 });
      addNotification(user, { title: 'Whole-schedule swap deadline', message: `Whole-schedule swap requests close on ${currentTerm.dates.normalSwapDeadline.toDateString()}.`, category: 'schedule', link: '/swap-groups', read: false, days: 3 });
    }
    if (state.workflowStatus === 'Swap Request Open') {
      addNotification(user, { title: 'Swap request submitted', message: 'Your whole-schedule swap request is open until a matching group is found.', category: 'schedule', link: '/swap-groups', read: true, days: 4 });
    }
  }

  const seatsUsed = new Map();
  for (const schedule of schedules) {
    for (const slotId of schedule.entries.flatMap((entry) => entry.assignedSlots)) {
      seatsUsed.set(String(slotId), (seatsUsed.get(String(slotId)) || 0) + 1);
    }
  }
  const capacityOf = new Map(offerings.flatMap((offering) => offering.slots.map((slot) => [String(slot._id), slot.capacity])));

  // An advising schedule: one lecture/tutorial/lab group per course (tutorials of the chosen lecture
  // group), with no clash and a free seat in every slot; found by backtracking.
  const pickSections = (codes) => {
    const numbers = (offering, type) => [...new Set(offering.slots.filter((slot) => slot.componentType === type)
      .map((slot) => groupNumberOf(slot.groupNumber)))].sort((a, b) => a - b);
    const sessions = (offering, type, number) => offering.slots
      .filter((slot) => slot.componentType === type && groupNumberOf(slot.groupNumber) === number);
    const optionsFor = (offering) => {
      const options = [];
      const lectures = numbers(offering, 'lecture');
      for (const lecture of lectures.length ? lectures : [null]) {
        const tutorials = numbers(offering, 'tutorial')
          .filter((number) => lecture === null || [null, lecture].includes(lectureGroupForTutorial(offering, number)));
        if (numbers(offering, 'tutorial').length && !tutorials.length) continue;
        for (const tutorial of tutorials.length ? tutorials : [null]) {
          const labs = numbers(offering, 'lab');
          for (const lab of labs.length ? labs : [null]) {
            options.push([
              ...(lecture === null ? [] : sessions(offering, 'lecture', lecture)),
              ...(tutorial === null ? [] : sessions(offering, 'tutorial', tutorial)),
              ...(lab === null ? [] : sessions(offering, 'lab', lab)),
            ]);
          }
        }
      }
      return options;
    };
    const chosenOfferings = codes.map((code) => {
      const offering = offeringByCode.get(code);
      if (!offering) throw new Error(`${code} is not offered in ${termLabel(currentTerm)}.`);
      return offering;
    });
    const search = (index, taken) => {
      if (index === chosenOfferings.length) return [];
      for (const option of optionsFor(chosenOfferings[index])) {
        const fits = option.every((slot) => (seatsUsed.get(String(slot._id)) || 0) < capacityOf.get(String(slot._id))
          && !taken.some((other) => slotsOverlap(slot, other))
          && !option.some((other) => other !== slot && slotsOverlap(slot, other)));
        if (!fits) continue;
        const rest = search(index + 1, [...taken, ...option]);
        if (rest) return [{ offering: chosenOfferings[index]._id, slots: option.map((slot) => slot._id) }, ...rest];
      }
      return null;
    };
    const result = search(0, []);
    if (!result) throw new Error(`No clash-free sections for ${codes.join(', ')}.`);
    return result;
  };

  ADVISING_STUDENTS.forEach((student, studentIndex) => {
    const advisor = student.advisor ? accounts[student.advisor] : null;
    const user = addUser({
      key: student.key, fullName: student.fullName, email: student.email, role: ROLES.ADVISING_STUDENT,
      inactive: student.inactive, createdAt: daysAgo(300),
    });
    user.advisor = advisor?._id ?? null;
    user.advisorEmail = advisor?.email ?? null;
    const profile = addProfile(user, student, 'Advising Student', advisor);
    if (student.previousAdvisor) {
      profile.advisorHistory.push({ advisor: accounts[student.previousAdvisor]._id, assignedAt: daysAgo(120), removedAt: daysAgo(40), reason: 'reassigned' });
    }
    if (advisor) profile.advisorHistory.push({ advisor: advisor._id, assignedAt: daysAgo(student.previousAdvisor ? 40 : 120), removedAt: null });
    const state = recordActions(profile, user, student.status, 'advising', advisor);

    // Academic history (Reqs 54-56, 61): semesters 1..s-1 in past terms, language courses in summers.
    const grades = student.standing === 'Probation' ? WEAK_GRADES : GOOD_GRADES;
    const passed = new Set();
    const failedCodes = new Set();
    const languageQueue = [...languageCourses];
    for (let semester = 1; semester < student.semester; semester += 1) {
      const term = termForSemester(student.semester, semester);
      semesterCourses(student.major, semester).forEach((entry, courseIndex) => {
        const result = student.results?.[entry.code];
        if (!result) {
          enrollments.push({ _id: newId(), student: user._id, course: entry._id, term: term._id, groupNumber: 1, status: 'completed', grade: grades[(studentIndex + semester + courseIndex) % grades.length], createdAt: term.dates.termEnd });
          passed.add(entry.code);
          return;
        }
        if (result.regular === 'FA') {
          enrollments.push({ _id: newId(), student: user._id, course: entry._id, term: term._id, groupNumber: 1, status: 'completed', grade: 'FA', createdAt: term.dates.termEnd });
          const record = { _id: newId(), student: profile._id, course: entry._id, term: term._id, attemptType: 'regular', gradePercentage: null, mandatoryReasons: ['unattended'], createdAt: term.dates.termEnd };
          courseRecords.push(record);
          for (let session = 1; session <= 8; session += 1) {
            attendance.push({
              _id: newId(), courseRecord: record._id, sessionKey: `week-${session}`,
              sessionDate: new Date(term.dates.teachingStart.getTime() + (session - 1) * 7 * DAY_MS),
              componentType: session % 2 ? 'lecture' : 'tutorial', attended: session <= 2, createdAt: term.dates.teachingEnd,
            });
          }
          failedCodes.add(entry.code);
          return;
        }
        const attempts = [['regular', result.regular], ['first-makeup', result.firstMakeup], ['second-makeup', result.secondMakeup]]
          .filter(([, percentage]) => percentage !== undefined);
        const finallyPassed = attempts.some(([, percentage]) => percentage >= PASS_PERCENTAGE);
        enrollments.push({ _id: newId(), student: user._id, course: entry._id, term: term._id, groupNumber: 1, status: 'completed', grade: result.regular >= PASS_PERCENTAGE ? 'C' : 'F', createdAt: term.dates.termEnd });
        for (const [attemptType, percentage] of attempts) {
          courseRecords.push({
            _id: newId(), student: profile._id, course: entry._id, term: term._id, attemptType, gradePercentage: percentage,
            mandatoryReasons: !finallyPassed && percentage < PASS_PERCENTAGE ? ['failed'] : [], createdAt: term.dates.termEnd,
          });
        }
        (finallyPassed ? passed : failedCodes).add(entry.code);
      });
      // After every Spring: up to two English/German courses in that year's Summer term.
      if (semester % 2 === 0) {
        const summer = summerAfter(term);
        for (const entry of languageQueue.filter((item) => item.recommendedSemester <= semester).slice(0, 2)) {
          languageQueue.splice(languageQueue.indexOf(entry), 1);
          enrollments.push({ _id: newId(), student: user._id, course: entry._id, term: summer._id, groupNumber: 1, status: 'completed', grade: grades[(studentIndex + semester) % grades.length], createdAt: summer.dates.termEnd });
          passed.add(entry.code);
        }
      }
    }
    if (student.approvedRemovals) profile.approvedMandatoryCourseRemovals = student.approvedRemovals.map((code) => course(code)._id);

    // Current-term schedule built by the advisor (Req 31).
    let studentSchedule = null;
    let sections = null;
    if (student.courses) {
      sections = pickSections(student.courses);
      for (const slotId of sections.flatMap((entry) => entry.slots)) {
        seatsUsed.set(String(slotId), (seatsUsed.get(String(slotId)) || 0) + 1);
      }
      const finished = ['Processed', 'Reopened'].includes(student.status);
      schedules.push({
        _id: newId(), student: profile._id, term: currentTerm._id, template: null, status: finished ? 'processed' : 'draft',
        entries: sections.map((entry) => ({ courseOffering: entry.offering, assignedSlots: entry.slots })), createdAt: daysAgo(10),
      });
      studentSchedule = {
        _id: newId(), student: user._id, studentProfile: profile._id, term: termSnapshot, termId: currentTerm._id,
        groupNumber: 'Advising', status: ADVISING_SCHEDULE_STATUS[student.status], courses: scheduledCourses(sections), createdAt: daysAgo(10),
      };
      studentSchedules.push(studentSchedule);
      if (finished) {
        for (const entry of sections) {
          const offering = offeringById.get(String(entry.offering));
          const lecture = offering.slots.find((slot) => slot.componentType === 'lecture' && entry.slots.some((id) => String(id) === String(slot._id)));
          enrollments.push({ _id: newId(), student: user._id, course: offering.course, term: currentTerm._id, groupNumber: lecture ? groupNumberOf(lecture.groupNumber) : 1, status: 'registered', grade: '', createdAt: daysAgo(5) });
        }
      }
    }

    // Scheduling preferences for the current term, saved as the Req 57 API would save them.
    if (student.preferences) {
      preferences.push({
        _id: newId(), student: profile._id, term: currentTerm._id,
        preferences: parsePreferencePayload({ preferences: student.preferences }), createdAt: daysAgo(15), updatedAt: daysAgo(6),
      });
    }

    // Wallet (Req 89): running balance after every transaction, oldest first.
    if (student.wallet) {
      const wallet = { _id: newId(), student: user._id, balance: 0, currency: 'EGP', createdAt: daysAgo(300) };
      for (const transaction of [...student.wallet].sort((a, b) => b.daysAgo - a.daysAgo)) {
        wallet.balance += transaction.type === 'refund_credit' ? transaction.amount : -transaction.amount;
        walletTransactions.push({
          _id: newId(), wallet: wallet._id, student: user._id, type: transaction.type, amount: transaction.amount, currency: 'EGP',
          relatedRequest: transaction.relatedRequest ?? null, relatedPayment: transaction.relatedPayment ?? null,
          resultingBalance: wallet.balance, createdAt: daysAgo(transaction.daysAgo),
        });
      }
      wallet.updatedAt = walletTransactions.at(-1)?.createdAt ?? wallet.createdAt;
      wallets.push(wallet);
    }

    expected.push({ type: 'advising', student, user, profile, status: student.status, state, studentSchedule, sections, passed, failedCodes });

    addNotification(user, { title: 'Welcome to the GUC scheduling system', message: 'Your account is ready. You can review your profile, academic history and schedule here.', category: 'system', link: '/profile', read: true, days: 20 });
    if (advisor) {
      addNotification(user, { title: 'Advisor assigned', message: `${advisor.fullName} (${advisor.email}) is your academic advisor.`, category: 'advising', link: '/profile', read: studentIndex % 2 === 0, days: 14 });
    }
    const statusNotice = {
      'Not Started': { title: 'Submit your scheduling preferences', message: `Preferences for ${termLabel(currentTerm)} can be submitted until ${currentTerm.dates.advisingDeadline.toDateString()}.`, link: '/preferences' },
      'Ready for Student Review': { title: 'Your draft schedule is ready for review', message: 'Your advisor marked your draft schedule ready for your review.', link: '/my-schedule' },
      'Awaiting Payment Choice': { title: 'Choose a payment option', message: 'Your schedule was approved. Choose how to pay for the extra hours.', link: '/wallet' },
      Processed: { title: 'Your schedule was processed', message: `Your ${termLabel(currentTerm)} schedule is final.`, link: '/my-schedule' },
      Reopened: { title: 'Your schedule was reopened', message: 'Your advisor reopened your processed schedule to update it.', link: '/my-schedule' },
    }[student.status];
    if (statusNotice) addNotification(user, { ...statusNotice, category: 'advising', read: false, days: 2 });
  });

  // Seat counts, as syncAssignedCounts() keeps them (Req 22: assigned-student count per group).
  for (const offering of offerings) {
    for (const slot of offering.slots) slot.assignedStudentsCount = seatsUsed.get(String(slot._id)) || 0;
  }

  // --- Staff notifications and the advisor-added mails (Reqs 5, 13) ---------------------------------
  for (const advisor of advisors) {
    const assigned = expected.filter((item) => item.type === 'advising' && String(item.profile.advisor) === String(advisor._id)).length;
    addNotification(advisor, { title: 'Added to the advising system', message: `${coordinator.fullName} added you to the advising system.`, category: 'system', link: '/mails', read: true, days: 45 });
    addNotification(advisor, { title: 'Advising students assigned', message: `You have ${assigned} advising student(s) assigned for ${termLabel(currentTerm)}.`, category: 'advising', link: '/advisor/students', read: false, days: 14 });
  }
  addNotification(coordinator, { title: 'Schedules waiting for approval', message: 'Some advising schedules are pending your approval or processing.', category: 'advising', link: '/students', read: false, days: 3 });
  addNotification(coordinator, { title: 'Normal students without a group', message: 'Some normal students are not assigned to a standard schedule group yet.', category: 'schedule', link: '/catalogue/templates', read: false, days: 5 });
  addNotification(coordinator, { title: `${termLabel(currentTerm)} offerings published`, message: 'Course offerings for the current term are published.', category: 'academic', link: '/catalogue', read: true, days: 40 });
  addNotification(accounts.admin, { title: `${termLabel(currentTerm)} is active`, message: `The term runs until ${currentTerm.dates.termEnd.toDateString()}.`, category: 'system', link: '/catalogue', read: true, days: 21 });
  addNotification(accounts.admin, { title: 'Unpublished offering', message: 'DMET 1062 is offered this term but not published yet.', category: 'academic', link: '/catalogue', read: false, days: 6 });

  const mails = advisors.map((advisor, index) => ({
    _id: newId(), recipient: { user: advisor._id, email: advisor.email }, sender: 'GUC Advising System',
    subject: 'You have been added to the advising system',
    body: `Dear ${advisor.fullName},\n\nYou have been added to the advising system as an active advisor.\n\nCoordinator: ${coordinator.fullName}\n\nYou can now log in, access assigned student profiles, and manage academic advising schedules.\n\nBest regards,\nGUC Advising System`,
    type: 'advisor_added', triggeredBy: { user: coordinator._id, fullName: coordinator.fullName, name: coordinator.fullName },
    sentAt: daysAgo(45), read: index % 2 === 0, readAt: index % 2 === 0 ? daysAgo(44) : null, createdAt: daysAgo(45),
  }));

  const terms = [...pastTerms.values(), currentTerm, upcomingTerm];
  return {
    now,
    currentTerm,
    upcomingTerm,
    accounts,
    offerings,
    courses,
    templates,
    standardGroups,
    expected,
    // Insert order: referenced documents first.
    collections: [
      { Model: User, docs: users },
      { Model: AcademicTerm, docs: terms },
      { Model: Course, docs: courses },
      { Model: CourseOffering, docs: offerings },
      { Model: ScheduleTemplate, docs: templates },
      { Model: StandardScheduleGroup, docs: standardGroups },
      { Model: StudentProfile, docs: profiles },
      { Model: Schedule, docs: schedules },
      { Model: StudentSchedule, docs: studentSchedules },
      { Model: WorkflowAction, docs: workflowActions },
      { Model: Enrollment, docs: enrollments },
      { Model: CourseRecord, docs: courseRecords },
      { Model: CourseAttendance, docs: attendance },
      { Model: SchedulingPreference, docs: preferences },
      { Model: Wallet, docs: wallets },
      { Model: WalletTransaction, docs: walletTransactions },
      { Model: Notification, docs: notifications },
      { Model: Mail, docs: mails },
    ],
  };
}

// ---------------------------------------------------------------------------------------------
// Verification
// ---------------------------------------------------------------------------------------------

const valueAt = (object, path) => path.split('.').reduce((value, key) => (value == null ? value : value[key]), object);

/**
 * Casts and validates every document with its Mongoose model (no database needed) and returns
 * plain objects ready for a raw insert. Timestamps are kept as built; __v starts at 0.
 */
export function prepareDocuments(plan) {
  return plan.collections.map(({ Model, docs }) => ({
    Model,
    docs: docs.map((raw) => {
      const document = new Model(raw);
      if (Model.schema.options.timestamps) {
        document.set('createdAt', raw.createdAt ?? plan.now);
        document.set('updatedAt', raw.updatedAt ?? raw.createdAt ?? plan.now);
      }
      const error = document.validateSync();
      if (error) throw new Error(`${Model.modelName} ${raw._id}: ${error.message}`);
      const object = document.toObject({ virtuals: false, getters: false, depopulate: true });
      if (Model.schema.options.versionKey !== false) object[Model.schema.options.versionKey || '__v'] = 0;
      return object;
    }),
  }));
}

/**
 * Checks the plan against the rules the app enforces. Throws with every problem found;
 * returns the prepared documents and document counts when everything holds.
 */
export async function verifySeedPlan(plan, { password = SEED_PASSWORD, comparePassword } = {}) {
  const problems = [];
  const check = (condition, message) => {
    if (!condition) problems.push(message);
  };
  const docsOf = (Model) => plan.collections.find((entry) => entry.Model === Model).docs;
  const users = docsOf(User);
  const profiles = docsOf(StudentProfile);
  const courses = docsOf(Course);
  const schedules = docsOf(Schedule);
  const studentSchedules = docsOf(StudentSchedule);
  const { currentTerm, offerings, templates, standardGroups } = plan;

  // 1. Amounts from the last page of the sheet, and the required accounts.
  const studentsOf = (role) => users.filter((user) => user.role === role);
  check(studentsOf(ROLES.ADVISING_STUDENT).length === 10, 'Expected 10 advising students.');
  check(studentsOf(ROLES.ADVISOR).length === 5, 'Expected 5 advisors.');
  check(studentsOf(ROLES.COORDINATOR).length === 1, 'Expected 1 coordinator.');
  check(studentsOf(ROLES.ADMINISTRATOR).length === 1, 'Expected 1 administrator.');
  check(courses.filter((entry) => entry.courseType === 'elective').length === 10, 'Expected 10 electives.');
  const required = {
    'seed.coordinator@guc.edu.eg': ROLES.COORDINATOR,
    'seed.admin@guc.edu.eg': ROLES.ADMINISTRATOR,
    'advisor@guc.edu.eg': ROLES.ADVISOR,
    'alice@student.guc.edu.eg': ROLES.ADVISING_STUDENT,
    'normal@student.guc.edu.eg': ROLES.NORMAL_STUDENT,
  };
  for (const [email, role] of Object.entries(required)) {
    const user = users.find((item) => item.email === email);
    check(user && user.role === role && user.accountStatus === 'active', `${email} must be an active ${role}.`);
  }
  for (const user of users) {
    check(validateRoleDomain(user.email, user.role).valid, `${user.email} does not match the ${user.role} email domain (Req 1).`);
  }
  if (comparePassword) {
    check(await comparePassword(password, users[0].passwordHash), 'The password hash does not match the seed password.');
  }

  // 2. Every course of the sheet's first page is in the catalogue with the sheet's hours.
  for (const [code, [semester, lecture, tutorial, lab]] of Object.entries(SHEET_COURSES)) {
    const entry = courses.find((item) => item.code === code);
    check(entry, `Sheet course ${code} is missing from the catalogue.`);
    if (!entry || semester === null) continue;
    const semesters = [entry.recommendedSemester, ...(entry.additionalCohorts || []).map((cohort) => cohort.semester)];
    check(semesters.includes(semester), `${code}: semester ${semester} expected.`);
    check(entry.lectureHours === lecture && entry.tutorialHours === tutorial && entry.labHours === lab, `${code}: hours differ from the sheet.`);
  }

  // 3. Profiles of advising students carry every field the sheet lists.
  for (const profile of profiles) {
    const user = users.find((item) => String(item._id) === String(profile.user));
    check(/^\d{2}-\d{4,5}$/.test(profile.studentId), `${profile.studentId}: student IDs use the XX-XXXX format.`);
    check(['CS', 'DMET'].includes(profile.major) && profile.faculty === 'MET', `${profile.studentId}: faculty MET and major CS or DMET.`);
    check(['Probation', 'Good Standing'].includes(profile.academicStanding), `${profile.studentId}: academic standing.`);
    check(typeof profile.gpa === 'number' && profile.currentSemester >= 1, `${profile.studentId}: GPA and study group.`);
    if (user.role === ROLES.ADVISING_STUDENT) check(profile.advisingReason, `${profile.studentId}: advising reason (Req 52).`);
    else check(!profile.advisor, `${profile.studentId}: normal students have no advisor (Req 14).`);
  }

  // 4. Terms: valid dates (Req 16 rules); the current term contains now with open deadlines.
  for (const term of docsOf(AcademicTerm)) {
    const d = term.dates;
    check(d.termStart < d.termEnd && d.teachingStart >= d.termStart && d.teachingEnd <= d.termEnd && d.teachingStart < d.teachingEnd
      && d.advisingDeadline >= d.termStart && d.advisingDeadline <= d.termEnd
      && d.normalSwapDeadline >= d.termStart && d.normalSwapDeadline <= d.termEnd, `${termLabel(term)}: invalid dates.`);
  }
  check(currentTerm.dates.termStart <= plan.now && plan.now <= currentTerm.dates.termEnd, 'The current term must contain the seed time.');
  check(plan.now < currentTerm.dates.advisingDeadline && plan.now < currentTerm.dates.normalSwapDeadline, 'Current deadlines must be open.');

  // 5. Offerings: no room double-booking and no instructor clash anywhere in the term (Req 25).
  const offeringById = new Map(offerings.map((offering) => [String(offering._id), offering]));
  const courseById = new Map(courses.map((entry) => [String(entry._id), entry]));
  const codeOf = (offering) => courseById.get(String(offering.course)).code;
  offerings.forEach((offering, index) => {
    for (const other of offerings.slice(index + 1)) {
      const sharedInstructor = offering.instructors.some((a) => other.instructors.some((b) => String(a) === String(b)));
      for (const slot of offering.slots) {
        for (const otherSlot of other.slots) {
          if (!slotsOverlap(slot, otherSlot)) continue;
          check(slot.location !== otherSlot.location, `Room ${slot.location} double-booked: ${codeOf(offering)} / ${codeOf(other)}.`);
          check(!sharedInstructor, `Instructor clash: ${codeOf(offering)} / ${codeOf(other)}.`);
        }
      }
    }
    offering.slots.forEach((slot, slotIndex) => offering.slots.slice(slotIndex + 1).forEach((otherSlot) => {
      check(!(slotsOverlap(slot, otherSlot) && slot.location === otherSlot.location), `${codeOf(offering)}: room double-booked inside the offering.`);
    }));
  });

  // 6. Templates follow every validateTemplateCourses() rule (Reqs 28-30).
  const populated = (offering) => ({ ...offering, course: courseById.get(String(offering.course)) });
  for (const template of templates) {
    const label = `${template.major} s${template.semester} g${template.groupNumber}`;
    const chosen = [];
    const tutorialNumbers = new Set();
    check(template.courses.length > 0, `${label}: no courses.`);
    for (const entry of template.courses) {
      const offering = offeringById.get(String(entry.offering));
      const code = codeOf(offering);
      check(String(offering.term) === String(template.term) && offering.published, `${label}: ${code} must be a published offering of the term.`);
      check(courseFitsCohort(populated(offering), template.major, template.semester), `${label}: ${code} is not a ${template.major} semester ${template.semester} course.`);
      const slots = entry.slots.map((slotId) => offering.slots.find((slot) => String(slot._id) === String(slotId)));
      check(slots.length > 0 && slots.every(Boolean), `${label}: ${code} has invalid slots.`);
      for (const type of new Set(offering.slots.map((slot) => slot.componentType))) {
        const ofType = slots.filter((slot) => slot.componentType === type);
        const groupNumbers = new Set(ofType.map((slot) => slot.groupNumber));
        check(groupNumbers.size === 1, `${label}: ${code} needs exactly one ${type} group.`);
        const [groupNumber] = groupNumbers;
        const fullGroup = offering.slots.filter((slot) => slot.componentType === type && slot.groupNumber === groupNumber);
        check(fullGroup.length === ofType.length, `${label}: ${code} ${type} ${groupNumber}: every session must be selected.`);
        if (type === 'lecture') check(groupNumberOf(groupNumber) === template.groupNumber, `${label}: ${code} must use lecture group ${template.groupNumber}.`);
        if (type === 'tutorial') {
          tutorialNumbers.add(groupNumberOf(groupNumber));
          const owner = lectureGroupForTutorial(offering, groupNumberOf(groupNumber));
          check(owner === null || owner === template.groupNumber, `${label}: ${code} tutorial ${groupNumber} belongs to lecture group ${owner}.`);
        }
      }
      for (const slot of slots) {
        check(!chosen.some((other) => slotsOverlap(slot, other)), `${label}: ${code} ${slot.componentType} clashes on ${slot.day}.`);
        chosen.push(slot);
      }
    }
    check(tutorialNumbers.size <= 1, `${label}: all courses must use the same tutorial group.`);
    const standard = standardGroups.find((group) => group.major === template.major && group.semester === template.semester
      && group.groupNumber === String(template.groupNumber));
    check(standard && standard.published === template.published && standard.courses.length === template.courses.length, `${label}: standard group copy (Req 34) differs.`);
  }

  // 7. Seats: every slot's assigned-student count equals the schedules using it, within capacity.
  const used = new Map();
  for (const schedule of schedules) {
    for (const slotId of schedule.entries.flatMap((entry) => entry.assignedSlots)) used.set(String(slotId), (used.get(String(slotId)) || 0) + 1);
  }
  for (const offering of offerings) {
    for (const slot of offering.slots) {
      check(slot.assignedStudentsCount === (used.get(String(slot._id)) || 0), `${codeOf(offering)} ${slot.groupNumber}: assigned count is out of sync.`);
      check(slot.assignedStudentsCount <= slot.capacity, `${codeOf(offering)} ${slot.groupNumber}: over capacity.`);
    }
  }

  // 8. Every student schedule is clash-free, and offerings in processed schedules stay published.
  for (const studentSchedule of studentSchedules) {
    const slots = studentSchedule.courses.flatMap((entry) => entry.slots.map((slot) => ({ ...slot, code: entry.courseCode })));
    slots.forEach((slot, index) => slots.slice(index + 1).forEach((other) => {
      check(!slotsOverlap(slot, other), `Schedule ${studentSchedule.studentProfile}: ${slot.code} clashes with ${other.code} on ${slot.day}.`);
    }));
  }
  for (const schedule of schedules.filter((item) => item.status === 'processed')) {
    for (const entry of schedule.entries) check(offeringById.get(String(entry.courseOffering)).published, 'A processed schedule uses an unpublished offering (Req 27).');
  }

  // 9. Students: workflow transitions, statuses and what each student can see.
  const actions = docsOf(WorkflowAction);
  for (const item of plan.expected) {
    const own = actions.filter((action) => String(action.studentProfile) === String(item.profile._id));
    let status = item.type === 'advising' ? 'Not Started' : null;
    for (const action of own) {
      const definition = WORKFLOW_ACTIONS[action.action];
      check(definition.studentType === item.type && (definition.from.includes('*') || definition.from.includes(status)), `${item.profile.studentId}: ${action.action} is not allowed from ${status}.`);
      status = definition.status;
    }
    const state = computeWorkflowState({ role: item.user.role, actions: own, term: currentTerm, now: plan.now });
    check(state.workflowStatus === item.status, `${item.profile.studentId}: status ${state.workflowStatus}, expected ${item.status}.`);
    check(item.profile.workflowStatus === state.workflowStatus && item.profile.blockingStep === state.blockingStep, `${item.profile.studentId}: stored status differs from the calculated one.`);

    if (item.type === 'normal') {
      if (item.template) {
        check(item.template.published && item.template.major === item.profile.major && item.template.semester === item.profile.currentSemester, `${item.profile.studentId}: assigned to a template of another cohort.`);
      }
      continue;
    }
    const mine = studentSchedules.find((entry) => String(entry.studentProfile) === String(item.profile._id));
    if (item.status === 'Not Started') {
      check(!mine, `${item.profile.studentId}: Not Started students have no schedule.`);
      continue;
    }
    check(mine, `${item.profile.studentId}: missing schedule.`);
    if (!mine) continue;
    check(STUDENT_VISIBLE.includes(mine.status) === (item.status !== 'Draft'), `${item.profile.studentId}: Req 31 visibility is wrong.`);
    for (const entry of item.sections) {
      const offering = offeringById.get(String(entry.offering));
      const code = codeOf(offering);
      const types = new Set(offering.slots.map((slot) => slot.componentType));
      const chosenTypes = new Set(entry.slots.map((slotId) => offering.slots.find((slot) => String(slot._id) === String(slotId)).componentType));
      check(types.size === chosenTypes.size, `${item.profile.studentId}: ${code} is missing a lecture, tutorial or lab.`);
      check(!item.passed.has(code), `${item.profile.studentId}: ${code} was already passed.`);
      for (const prerequisite of courseById.get(String(offering.course)).prerequisites) {
        check(item.passed.has(prerequisite), `${item.profile.studentId}: ${code} needs ${prerequisite}, which is not passed.`);
      }
    }
  }

  // 10. History rows are consistent: failing grades only where intended, FA rows have attendance.
  for (const enrollment of docsOf(Enrollment).filter((item) => item.status === 'completed')) {
    if (enrollment.grade === 'FA') {
      const record = docsOf(CourseRecord).find((item) => String(item.course) === String(enrollment.course) && String(item.term) === String(enrollment.term) && item.mandatoryReasons.includes('unattended'));
      check(record && docsOf(CourseAttendance).some((row) => String(row.courseRecord) === String(record._id)), 'An FA grade needs an unattended course record with attendance (Req 61).');
    } else if (isFailingGrade(enrollment.grade)) {
      check(docsOf(CourseRecord).some((item) => String(item.course) === String(enrollment.course) && item.attemptType === 'regular'), 'An F grade needs its regular course record (Req 61).');
    }
  }

  // 11. Wallets: balances never negative and equal to the last transaction (Req 89).
  for (const wallet of docsOf(Wallet)) {
    const transactions = docsOf(WalletTransaction).filter((item) => String(item.wallet) === String(wallet._id));
    check(transactions.every((item) => item.resultingBalance >= 0 && (item.relatedRequest || item.relatedPayment)), 'Wallet transaction without a reference or with a negative balance.');
    check(wallet.balance === (transactions.at(-1)?.resultingBalance ?? 0), 'Wallet balance differs from its last transaction.');
  }

  // 12. Schema validation and unique indexes.
  let prepared = [];
  try {
    prepared = prepareDocuments(plan);
  } catch (error) {
    problems.push(error.message);
  }
  const preparedUsers = prepared.find(({ Model }) => Model === User)?.docs || [];
  check(preparedUsers.every((user) => user.passwordHash === users[0].passwordHash), 'Every account needs the seed password hash (Req 1).');
  for (const { Model, docs } of prepared) {
    for (const [fields, options] of Model.schema.indexes()) {
      if (!options?.unique) continue;
      const seen = new Set();
      for (const doc of docs) {
        const key = JSON.stringify(Object.keys(fields).map((path) => String(valueAt(doc, path))));
        check(!seen.has(key), `${Model.modelName}: duplicate unique key ${key}.`);
        seen.add(key);
      }
    }
  }

  if (problems.length) {
    const error = new Error(`The seed plan has ${problems.length} problem(s):\n  - ${problems.join('\n  - ')}`);
    error.problems = problems;
    throw error;
  }
  return {
    prepared,
    counts: Object.fromEntries(prepared.map(({ Model, docs }) => [Model.collection.collectionName, docs.length])),
  };
}
