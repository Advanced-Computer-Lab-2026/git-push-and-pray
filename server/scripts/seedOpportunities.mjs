/* global console, process */
// Opportunities demo seed. Idempotent: only adds what is missing, never deletes or overwrites data.
//  - 7 open opportunities (nursery, school tutoring, graduation ushers and others). Once they have
//    started, running the seed again adds a new round with later dates.
//  - 1 finished opportunity both demo students completed, so each has a certificate to download
//  - 1 finished opportunity waiting for the administrator to confirm completion
//  - 1 normal and 1 advising demo student (password Opportunities-2026!)
//
//   npm run seed:opportunities --workspace=@guc-schedule/server
import dns from 'node:dns';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { env } from '../src/config/env.js';
import { SIGNUP_STATUS } from '../src/constants/opportunity.js';
import { ROLES } from '../src/constants/roles.js';
import Opportunity from '../src/models/Opportunity.js';
import OpportunitySignup from '../src/models/OpportunitySignup.js';
import StudentProfile from '../src/models/StudentProfile.js';
import User from '../src/models/User.js';

const PASSWORD = 'Opportunities-2026!';
const DAY_MS = 86_400_000;
const SEMESTER_WEEKS = 16;

const STUDENTS = [
  { fullName: 'Opportunity Normal Student', email: 'opp.normal@student.guc.edu.eg', role: ROLES.NORMAL_STUDENT, studentType: 'Normal Student', studentId: '58-98001' },
  { fullName: 'Opportunity Advising Student', email: 'opp.advising@student.guc.edu.eg', role: ROLES.ADVISING_STUDENT, studentType: 'Advising Student', studentId: '58-98002' },
];

const OPEN = [
  {
    title: 'Nursery Babysitter', department: 'GUC Nursery', category: 'childcare', weeks: SEMESTER_WEEKS, startsInDays: 14, pay: 3000, places: 8,
    commitment: 'Two afternoons a week, 4 hours each',
    description: 'Look after the children of teaching assistants while their parents teach. You help with play time, snacks and story time, always alongside a nursery supervisor.',
  },
  {
    title: 'Mathematics Tutor, Grades 4 to 6', department: 'GUC School', category: 'tutoring', weeks: SEMESTER_WEEKS, startsInDays: 14, pay: 3200, places: 4,
    commitment: 'Two sessions a week, 90 minutes each',
    description: 'Teach a small group of pupils at the GUC school for kids. You explain the week\'s lesson again, solve exercises together and send the class teacher a short note after each session.',
  },
  {
    title: 'Science Tutor, Grades 7 to 9', department: 'GUC School', category: 'tutoring', weeks: SEMESTER_WEEKS, startsInDays: 14, pay: 3500, places: 3,
    commitment: 'Two sessions a week, 2 hours each',
    description: 'Support preparatory pupils in physics, chemistry and biology, and help them prepare for their monthly tests.',
  },
  {
    title: 'German Tutor, Grades 1 to 3', department: 'GUC School', category: 'tutoring', weeks: SEMESTER_WEEKS, startsInDays: 14, pay: 2800, places: 4,
    commitment: 'Two sessions a week, 1 hour each',
    description: 'Help young pupils with their first German words through songs, reading and games. You should be comfortable at level A2 or above.',
  },
  {
    title: 'Graduation Ceremony Usher', department: 'Events Office', category: 'events', weeks: 2, startsInDays: 21, pay: 2000, places: 30,
    commitment: 'Rehearsals on weekdays, then the full ceremony days',
    description: 'Welcome graduates and their families, guide them to their seats and help the organisers keep the ceremony on time. Rehearsals are part of the job.',
  },
  {
    title: 'Library Help Desk Assistant', department: 'Main Library', category: 'campus', weeks: SEMESTER_WEEKS, startsInDays: 14, pay: 2500, places: 5,
    commitment: '6 hours a week, between your lectures',
    description: 'Help students find books, return items to the shelves and answer questions at the help desk.',
  },
  {
    title: 'Career Fair Crew', department: 'Career Center', category: 'events', weeks: 3, startsInDays: 28, pay: 2200, places: null,
    commitment: 'Preparation in the afternoons, then two full fair days',
    description: 'Set up company booths, register visitors and guide employers around campus during the career fair.',
  },
];

const daysFromToday = (days) => new Date(new Date(Date.now() + days * DAY_MS).setUTCHours(0, 0, 0, 0));
const firstDayAfter = (startDate, weeks) => new Date(startDate.getTime() + weeks * 7 * DAY_MS);
const lastDay = (startDate, weeks) => new Date(firstDayAfter(startDate, weeks).getTime() - DAY_MS);

async function upsertStudent({ studentType, studentId, ...person }, passwordHash) {
  const user = await User.findOneAndUpdate(
    { email: person.email },
    { $setOnInsert: { ...person, accountStatus: 'active', passwordHash } },
    { new: true, upsert: true, setDefaultsOnInsert: true },
  ).lean();
  await StudentProfile.updateOne(
    { user: user._id },
    { $setOnInsert: { user: user._id, studentId, studentType, major: 'CS', faculty: 'MET', currentSemester: 5, academicStanding: 'Good Standing' } },
    { upsert: true },
  );
  return user;
}

async function seedOpen({ weeks, startsInDays, ...details }) {
  const joinable = { title: details.title, startDate: { $gt: new Date() } };
  if (await Opportunity.exists(joinable)) return false;
  const startDate = daysFromToday(startsInDays);
  await Opportunity.create({ ...details, startDate, endDate: lastDay(startDate, weeks) });
  return true;
}

/** A finished opportunity with both demo students signed up. */
async function seedFinished(details, students, signup) {
  if (await Opportunity.exists({ title: details.title })) return;
  const startDate = daysFromToday(-15);
  const opportunity = await Opportunity.create({
    ...details, startDate, endDate: lastDay(startDate, 2), placesTaken: students.length,
  });
  await OpportunitySignup.insertMany(students.map((student) => ({ opportunity: opportunity._id, student: student._id, ...signup })));
}

async function main() {
  if (env.mongoDnsServers.length > 0) dns.setServers(env.mongoDnsServers);
  await mongoose.connect(env.mongoUri, { dbName: env.mongoDbName, serverSelectionTimeoutMS: 15000 });

  const passwordHash = await bcrypt.hash(PASSWORD, 10);
  const students = [];
  for (const student of STUDENTS) students.push(await upsertStudent(student, passwordHash));

  let added = 0;
  for (const details of OPEN) if (await seedOpen(details)) added += 1;

  await seedFinished({
    title: 'New Students Orientation Guide', department: 'Student Affairs', category: 'events', pay: 2100, places: 20,
    commitment: 'Mornings during the orientation weeks',
    description: 'Show new students around campus and answer their first questions about university life.',
  }, students, { status: SIGNUP_STATUS.COMPLETED, decidedAt: new Date() });
  await seedFinished({
    title: 'Exam Week Information Desk', department: 'Student Affairs', category: 'campus', pay: 2000, places: 10,
    commitment: '3 hours a day during the exam weeks',
    description: 'Direct students to their exam halls and answer questions about seat numbers.',
  }, students, { status: SIGNUP_STATUS.ACTIVE });

  console.log(`Opportunities demo ready in "${env.mongoDbName}" (${added} open opportunities added).`);
  console.log(`Demo students (password ${PASSWORD}):`);
  STUDENTS.forEach((student) => console.log(`  ${student.role.padEnd(16)} ${student.email}`));
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
