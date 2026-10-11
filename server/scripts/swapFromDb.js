// server/scripts/swapFromDb.js
// Usage: node scripts/swapFromDb.js --email=student@student.guc.edu.eg
// Everything comes from the database. The only input is the student's email.
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import User from '../src/models/User.js';
import StudentProfile from '../src/models/StudentProfile.js';
import StudentSchedule from '../src/models/StudentSchedule.js';
import StandardScheduleGroup from '../src/models/StandardScheduleGroup.js';

dotenv.config({ path: fileURLToPath(new URL('../.env', import.meta.url)) });

const email = (process.argv.find((a) => a.startsWith('--email=')) || '').slice(8).trim().toLowerCase();
if (!email) {
  console.error('Usage: node scripts/swapFromDb.js --email=student@student.guc.edu.eg');
  process.exit(1);
}

const codesOf = (courses) =>
  [...new Set((courses || []).map((c) => String(c.courseCode).trim().toUpperCase()))].sort().join('|');

async function upsertGroup(profile, term, groupNumber, courses) {
  await StandardScheduleGroup.updateOne(
    {
      'term.academicYear': term.academicYear,
      'term.season': term.season,
      major: profile.major,
      semester: profile.currentSemester,
      groupNumber: String(groupNumber),
    },
    { $set: { term: { academicYear: term.academicYear, season: term.season }, courses, published: true } },
    { upsert: true },
  );
}

async function main() {
  await mongoose.connect(process.env.MONGODB_URI, { dbName: 'test' });

  const user = await User.findOne({ email }).lean();
  if (!user) throw new Error(`No user with email ${email}`);
  const target = await StudentSchedule.findOne({ student: user._id, status: 'Processed' }).lean();
  if (!target) throw new Error('This student has no processed schedule');
  const tp = await StudentProfile.findOne({ user: user._id }).lean();
  if (!tp) throw new Error('This student has no profile');

  const targetCodes = codesOf(target.courses);
  const term = target.term;

  // 1. Look for a real match: another processed schedule, same term, same courses, different group.
  const sameTerm = await StudentSchedule.find({ termId: target.termId, status: 'Processed' }).lean();
  const match = sameTerm.find(
    (s) =>
      String(s.student) !== String(user._id) &&
      String(s.groupNumber) !== String(target.groupNumber) &&
      codesOf(s.courses) === targetCodes,
  );

  if (match) {
    console.log(`Real match found in the database: group ${match.groupNumber} (student ${match.student}).`);
    await upsertGroup(tp, term, target.groupNumber, target.courses);
    await upsertGroup(tp, term, match.groupNumber, match.courses);
  } else {
    // 2. No real match. Give another existing student from the database the same courses in a new group.
    const newGroup = String(Number(target.groupNumber) + 1);
    const candidates = await StudentProfile.find({
      user: { $ne: user._id },
      studentType: /normal/i,
      major: tp.major,
      currentSemester: tp.currentSemester,
    }).lean();

    let partner = null;
    for (const candidate of candidates) {
      const busy = await StudentSchedule.exists({ studentProfile: candidate._id, termId: target.termId });
      if (!busy) {
        partner = candidate;
        break;
      }
    }
    if (!partner) throw new Error('No other normal student in the database is free this term to swap with');

    await StudentSchedule.updateOne(
      { studentProfile: partner._id, termId: target.termId },
      {
        $set: {
          student: partner.user,
          studentProfile: partner._id,
          term,
          termId: target.termId,
          groupNumber: newGroup,
          status: 'Processed',
          courses: target.courses,
        },
      },
      { upsert: true },
    );
    await upsertGroup(tp, term, target.groupNumber, target.courses);
    await upsertGroup(tp, term, newGroup, target.courses);
    console.log(`No real match existed. Created one: student ${partner.studentId} is now in group ${newGroup} with the same courses.`);
  }

  console.log(`Swap page for ${email} now has the other group. Term: ${term.season} ${term.academicYear}.`);
}

main()
  .catch((error) => {
    console.error('Failed:', error.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());