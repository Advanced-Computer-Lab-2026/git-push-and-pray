/* global console, process */
// Peer Tutor Program demo seed. Idempotent: upserts by email / code, never deletes data.
//  - 1 advisor, 3 eligible tutors (GPA 1.3, grade A in CSEN 301), 3 tutees
//  - CSEN 301 with sample material, 1 approved practice test, tutee 1's pre-test + report
//  - 1 approved pairing (tutor 1 -> tutee 1)
// Login with any seeded email and the password Peer-Tutor-2026!
//
//   npm run seed:peer-tutor --workspace=@guc-schedule/server
import dns from 'node:dns';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { env } from '../src/config/env.js';
import AcademicTerm from '../src/models/AcademicTerm.js';
import Course from '../src/models/Course.js';
import Enrollment from '../src/models/Enrollment.js';
import StudentProfile from '../src/models/StudentProfile.js';
import User from '../src/models/User.js';
import {
  AnalysisReport, Attempt, Material, Pairing, PracticeTest, TutorPolicy, TutorProfile,
} from '../src/models/peerTutor/index.js';
import { materialHash, scoreAnswers } from '../src/services/peerTutor/testService.js';

const FIXTURES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../seed/peerTutor');
const PASSWORD = 'Peer-Tutor-2026!';
const TOPICS = ['Trees', 'Stacks and Queues', 'Hashing', 'Heaps'];

const PEOPLE = [
  { key: 'advisor', fullName: 'Dr. Peer Advisor', email: 'pt.advisor@guc.edu.eg', role: 'advisor' },
  ...[1, 2, 3].map((n) => ({ key: `tutor${n}`, fullName: `Tutor Student ${n}`, email: `pt.tutor${n}@student.guc.edu.eg`, role: 'advising-student', gpa: 1.3, grade: 'A' })),
  ...[1, 2, 3].map((n) => ({ key: `tutee${n}`, fullName: `Tutee Student ${n}`, email: `pt.tutee${n}@student.guc.edu.eg`, role: 'advising-student', gpa: 3.3, grade: 'D' })),
];

async function upsertUser(person, passwordHash) {
  return User.findOneAndUpdate(
    { email: person.email },
    {
      $set: { fullName: person.fullName, role: person.role, accountStatus: 'active', ...(person.role === 'advisor' && { advisingStatus: 'active' }) },
      $setOnInsert: { passwordHash },
    },
    { new: true, upsert: true, setDefaultsOnInsert: true },
  ).lean();
}

async function main() {
  if (env.mongoDnsServers.length > 0) dns.setServers(env.mongoDnsServers);
  await mongoose.connect(env.mongoUri, { dbName: env.mongoDbName, serverSelectionTimeoutMS: 15000 });

  const passwordHash = await bcrypt.hash(PASSWORD, 10);
  const users = {};
  for (const person of PEOPLE) users[person.key] = await upsertUser(person, passwordHash);

  const course = await Course.findOneAndUpdate(
    { codeKey: 'csen 301' },
    {
      $setOnInsert: {
        code: 'CSEN 301', codeKey: 'csen 301', name: 'Data Structures', creditHours: 6, courseType: 'core',
        faculty: 'MET', major: 'CS', recommendedSemester: 3, offeringSeasons: ['Winter', 'Spring'], prerequisites: [],
      },
    },
    { new: true, upsert: true, setDefaultsOnInsert: true },
  ).lean();
  const term = await AcademicTerm.findOneAndUpdate(
    { academicYear: '2025/2026', season: 'Winter' },
    { $setOnInsert: { academicYear: '2025/2026', season: 'Winter', status: 'Completed' } },
    { new: true, upsert: true, setDefaultsOnInsert: true },
  ).lean();

  let studentNumber = 97001;
  for (const person of PEOPLE.filter((p) => p.role !== 'advisor')) {
    const user = users[person.key];
    studentNumber += 1;
    await StudentProfile.updateOne(
      { user: user._id },
      {
        $set: { gpa: person.gpa, advisor: users.advisor._id },
        $setOnInsert: {
          user: user._id, studentId: `58-${studentNumber}`, studentType: 'Advising Student', major: 'CS', faculty: 'MET',
          currentSemester: 5, academicStanding: 'Good Standing',
        },
      },
      { upsert: true },
    );
    await Enrollment.updateOne(
      { student: user._id, course: course._id, term: term._id },
      { $set: { status: 'completed', grade: person.grade }, $setOnInsert: { groupNumber: 1 } },
      { upsert: true },
    );
  }

  await TutorPolicy.updateOne({ key: 'default' }, { $setOnInsert: { key: 'default' } }, { upsert: true });
  for (const n of [1, 2, 3]) {
    await TutorProfile.updateOne(
      { student: users[`tutor${n}`]._id, course: course._id },
      { $set: { status: 'approved', decidedBy: users.advisor._id, eligibility: { gpa: 1.3, courseGradePoint: 1.0 } } },
      { upsert: true },
    );
  }

  const text = (await fs.readFile(path.join(FIXTURES, 'material.txt'), 'utf8')).trim();
  const hash = materialHash(course._id, text, TOPICS);
  const material = await Material.findOneAndUpdate(
    { hash },
    { $setOnInsert: { course: course._id, advisor: users.advisor._id, title: 'Week 5 revision notes', text, topics: TOPICS, hash } },
    { new: true, upsert: true },
  ).lean();
  const { questions } = JSON.parse(await fs.readFile(path.join(FIXTURES, 'practiceTest.json'), 'utf8'));
  const test = await PracticeTest.findOneAndUpdate(
    { materialHash: hash },
    { $setOnInsert: { material: material._id, course: course._id, materialHash: hash, questions, status: 'approved', source: 'fixture' } },
    { new: true, upsert: true },
  ).lean();

  const pairing = await Pairing.findOneAndUpdate(
    { tutor: users.tutor1._id, tutee: users.tutee1._id, course: course._id, status: { $in: ['pending', 'approved'] } },
    { $set: { status: 'approved', advisor: users.advisor._id }, $setOnInsert: { rewardType: 'wallet' } },
    { new: true, upsert: true },
  ).lean();

  // Tutee 1 got Trees and Stacks right, Hashing and Heaps wrong.
  const answers = questions.map((q) => (['Hashing', 'Heaps'].includes(q.topic) ? (q.answer + 1) % q.options.length : q.answer));
  const { score, topicScores } = scoreAnswers(questions, answers);
  const attempt = await Attempt.findOneAndUpdate(
    { student: users.tutee1._id, test: test._id, kind: 'pre' },
    { $setOnInsert: { pairing: pairing._id, answers, score, topicScores } },
    { new: true, upsert: true },
  ).lean();
  const report = JSON.parse(await fs.readFile(path.join(FIXTURES, 'analysisReport.json'), 'utf8'));
  await AnalysisReport.updateOne(
    { attempt: attempt._id },
    { $setOnInsert: { student: users.tutee1._id, weakTopics: report.weakTopics, summary: report.summary, status: 'ready', source: 'fixture' } },
    { upsert: true },
  );

  console.log(`Peer tutor demo ready in "${env.mongoDbName}". Accounts (password ${PASSWORD}):`);
  PEOPLE.forEach((p) => console.log(`  ${p.role.padEnd(16)} ${p.email}`));
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
