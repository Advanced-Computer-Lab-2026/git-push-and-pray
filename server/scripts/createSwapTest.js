// server/scripts/createSwapTest.js
// Makes a second group with the SAME courses as the target student's group, so it appears
// on the target's swap page, and gives another student a processed schedule in that group.
// Safe to run again: both writes are upserts.
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import StudentProfile from '../src/models/StudentProfile.js';
import StudentSchedule from '../src/models/StudentSchedule.js';
import StandardScheduleGroup from '../src/models/StandardScheduleGroup.js';

dotenv.config({ path: fileURLToPath(new URL('../.env', import.meta.url)) });

const TARGET_USER_ID = '6acb6ab125c592b1f24601af'; // the student you log in as
const OTHER_USER_ID = '6acb50515100b45f8351a705'; // Seif Ashraf
const OTHER_GROUP_NUMBER = '1';

async function main() {
  if (!process.env.MONGODB_URI) throw new Error('MONGODB_URI is not set in server/.env');
  await mongoose.connect(process.env.MONGODB_URI, { dbName: 'test' });

  const target = await StudentSchedule.findOne({ student: TARGET_USER_ID, status: 'Processed' }).lean();
  if (!target) throw new Error('Target student has no processed schedule');

  const targetProfile = await StudentProfile.findOne({ user: TARGET_USER_ID }).lean();
  const otherProfile = await StudentProfile.findOne({ user: OTHER_USER_ID }).lean();
  if (!targetProfile) throw new Error('Target student has no profile');
  if (!otherProfile) throw new Error('Other student has no profile');

  const groupFilter = (groupNumber) => ({
    'term.academicYear': target.term.academicYear,
    'term.season': target.term.season,
    major: targetProfile.major,
    semester: targetProfile.currentSemester,
    groupNumber,
  });

  // 1. Published group with the same courses, so it shows on the target's swap page.
  const original = await StandardScheduleGroup.findOne(groupFilter(String(target.groupNumber))).lean();
  if (!original) {
    throw new Error(`No standard group ${target.groupNumber} exists for ${target.term.season} ${target.term.academicYear}`);
  }
  await StandardScheduleGroup.updateOne(
    groupFilter(OTHER_GROUP_NUMBER),
    { $set: { courses: original.courses, published: true } },
    { upsert: true },
  );

  // 2. The other student's processed schedule in that group.
  await StudentSchedule.updateOne(
    { studentProfile: otherProfile._id, termId: target.termId },
    {
      $set: {
        student: OTHER_USER_ID,
        studentProfile: otherProfile._id,
        term: target.term,
        termId: target.termId,
        groupNumber: OTHER_GROUP_NUMBER,
        status: 'Processed',
        courses: target.courses,
      },
    },
    { upsert: true },
  );

  console.log(`Group ${OTHER_GROUP_NUMBER} now exists with the same ${target.courses.length} courses as group ${target.groupNumber}.`);
  console.log(`Other student is in group ${OTHER_GROUP_NUMBER}.`);
  if (otherProfile.major !== targetProfile.major || otherProfile.currentSemester !== targetProfile.currentSemester) {
    console.log(`Note: the other student is ${otherProfile.major} semester ${otherProfile.currentSemester}, not the same cohort. The swap still works for testing.`);
  }
}

main()
  .catch((error) => {
    console.error('Failed:', error.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());