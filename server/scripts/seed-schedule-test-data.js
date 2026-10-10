// Adds schedule groups from a JSON file. It never deletes, and it never changes groups that already exist.
// Usage: node scripts/seedScheduleGroups.js data/test_schedule_groups.json
import 'dotenv/config';
import fs from 'fs';
import mongoose from 'mongoose';
import Course from '../models/Course.js';
import AcademicTerm from '../models/AcademicTerm.js';
import ScheduleGroup from '../models/ScheduleGroup.js';

const file = process.argv[2];
if (!file) {
  console.error('Pass the path to the JSON file.');
  process.exit(1);
}
if (!process.env.MONGODB_URI) {
  console.error('MONGODB_URI is not set.');
  process.exit(1);
}

const entries = JSON.parse(fs.readFileSync(file, 'utf8'));

await mongoose.connect(process.env.MONGODB_URI, { dbName: 'test' });

let added = 0;
let existing = 0;
let skipped = 0;

for (const entry of entries) {
  const course = await Course.findOne({ code: entry.courseCode.trim().toUpperCase() });
  const term = await AcademicTerm.findOne({
    academicYear: entry.term.academicYear,
    season: entry.term.season,
  });

  if (!course || !term) {
    const reason = !course ? 'course not found' : 'term not found (create it in the app first)';
    console.warn(`Skipped ${entry.courseCode} group ${entry.groupNumber}: ${reason}`);
    skipped++;
    continue;
  }

  // $setOnInsert: groups that already exist are left exactly as they are
  const result = await ScheduleGroup.updateOne(
    { term: term._id, course: course._id, groupNumber: entry.groupNumber },
    {
      $setOnInsert: {
        term: term._id,
        course: course._id,
        groupNumber: entry.groupNumber,
        isStandard: entry.isStandard ?? true,
        sessions: entry.sessions,
      },
    },
    { upsert: true }
  );

  if (result.upsertedCount) added++;
  else existing++;
}

console.log(`Added ${added}, already existed ${existing}, skipped ${skipped}.`);
await mongoose.disconnect();