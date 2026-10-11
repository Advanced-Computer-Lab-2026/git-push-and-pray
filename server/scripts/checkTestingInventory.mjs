// READ-ONLY check of the data the evaluation sheet requires before any evaluation:
//   10 advising students (student ID, full name, GPA, faculty MET, major CS/DMET, academic standing,
//   study group / semester, enrollment status), all CS and DMET courses, 10 electives,
//   5 advisors, 1 coordinator, 1 administrator.
// Nothing is written or deleted.
//
//   node server/scripts/checkTestingInventory.mjs
import dns from 'node:dns';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import { env } from '../src/config/env.js';
import Course from '../src/models/Course.js';
import StudentProfile from '../src/models/StudentProfile.js';
import User from '../src/models/User.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const curriculum = JSON.parse(fs.readFileSync(path.join(__dirname, '../src/utils/curriculumData.json'), 'utf8'));
const codeKey = (code) => String(code).trim().replace(/\s+/g, ' ').toLowerCase();

if (env.mongoDnsServers.length) dns.setServers(env.mongoDnsServers);
await mongoose.connect(env.mongoUri, { dbName: env.mongoDbName, serverSelectionTimeoutMS: 15000 });

const line = (ok, text) => console.log(`${ok ? 'OK  ' : 'MISS'}  ${text}`);
try {
  console.log(`Database: ${env.mongoDbName}\n`);

  const advisingUsers = await User.find({ role: 'advising-student' }).select('_id accountStatus').lean();
  const advisingProfiles = await StudentProfile.find({ user: { $in: advisingUsers.map(({ _id }) => _id) } }).lean();
  const complete = advisingProfiles.filter((profile) =>
    profile.studentId && profile.gpa != null && profile.faculty === 'MET' && ['CS', 'DMET'].includes(profile.major)
    && profile.academicStanding && profile.currentSemester);
  line(complete.length >= 10, `advising students with all required fields: ${complete.length} (of ${advisingProfiles.length} advising profiles)`);
  const statuses = advisingUsers.reduce((acc, user) => ({ ...acc, [user.accountStatus]: (acc[user.accountStatus] || 0) + 1 }), {});
  console.log(`      enrollment status: ${JSON.stringify(statuses)}`);
  const standings = [...new Set(advisingProfiles.map((profile) => profile.academicStanding))];
  console.log(`      academic standing values: ${JSON.stringify(standings)}`);

  const counts = Object.fromEntries(await Promise.all(['advisor', 'coordinator', 'administrator'].map(async (role) => [
    role,
    await User.countDocuments({ role, accountStatus: 'active' }),
  ])));
  line(counts.advisor >= 5, `active advisors: ${counts.advisor}`);
  line(counts.coordinator >= 1, `active coordinators: ${counts.coordinator}`);
  line(counts.administrator >= 1, `active administrators: ${counts.administrator}`);

  const courses = await Course.find({}).select('code codeKey courseType major recommendedSemester').lean();
  const present = new Set(courses.map((course) => course.codeKey || codeKey(course.code)));
  const missing = curriculum.filter((course) => !present.has(codeKey(course.code))).map((course) => course.code);
  line(missing.length === 0, `curriculum courses present: ${curriculum.length - missing.length}/${curriculum.length}${missing.length ? ` (missing: ${missing.join(', ')})` : ''}`);
  const electives = courses.filter((course) => course.courseType === 'elective' && !/x{3,}/i.test(course.code));
  line(electives.length >= 10, `electives: ${electives.length}`);
  const placeholders = courses.filter((course) => /x{3,}/i.test(course.code)).map((course) => course.code);
  if (placeholders.length) console.log(`NOTE  placeholder course codes from the sheet are stored as courses: ${placeholders.join(' | ')}`);
} finally {
  await mongoose.disconnect();
}
