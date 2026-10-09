// Test data for reqs 33 + 34.   Usage (from the repo root):
//   node server/scripts/seed-schedule-test-data.js alice@student.guc.edu.eg
// Needs MONGODB_URI in server/.env. Safe to run again (it replaces its own test data).
import 'dotenv/config';
import mongoose from 'mongoose';
import User from '../src/models/User.js';
import StudentSchedule from '../src/models/StudentSchedule.js';
import StandardScheduleGroup from '../src/models/StandardScheduleGroup.js';
import { DAYS } from '../src/models/scheduleSchemas.js';

const email = (process.argv[2] ?? 'alice@student.guc.edu.eg').toLowerCase();
const term = { academicYear: '2026-2027', season: 'Winter' };

// codes taken from your test courses collection
const SUBJECTS = [
  ['CSEN 101', 'Introduction to Computer Science', 3],
  ['MATH 101', 'Calculus I', 3],
  ['PHYS 101', 'General Physics I', 3],
];

// shift moves every class to different days so each group has a different weekly schedule
const buildCourses = (subjects, shift) =>
  subjects.map(([courseCode, courseName, creditHours], i) => {
    const day = (offset) => DAYS[(i + shift + offset) % DAYS.length];
    const slots = [
      {
        type: 'lecture',
        groupNumber: '1',
        day: day(0),
        startTime: '08:30',
        endTime: '10:00',
        room: `H${i + 1}`,
        instructor: 'Dr. Test',
      },
      {
        type: 'tutorial',
        groupNumber: `${i + 1}`,
        day: day(1),
        startTime: '10:15',
        endTime: '11:45',
        room: `C${i + 1}`,
        instructor: 'TA Test',
      },
    ];
    if (courseCode !== 'MATH 101') {
      slots.push({
        type: 'lab',
        groupNumber: `${i + 1}`,
        day: day(2),
        startTime: '12:15',
        endTime: '13:45',
        room: `L${i + 1}`,
        instructor: 'TA Lab',
      });
    }
    return { courseCode, courseName, creditHours, slots };
  });

const groupDoc = (groupNumber, shift, { subjects = SUBJECTS, published = true } = {}) => ({
  term,
  major: 'CS',
  semester: 1,
  groupNumber,
  published,
  courses: buildCourses(subjects, shift),
});

await mongoose.connect(process.env.MONGODB_URI, { dbName: 'test' });

const student = await User.findOne({ email });
if (!student) {
  console.error(`No user with email ${email}. Pick one from your users collection.`);
  process.exit(1);
}

await StudentSchedule.deleteMany({ student: student._id });
await StandardScheduleGroup.deleteMany({
  'term.academicYear': term.academicYear,
  'term.season': term.season,
});

await StudentSchedule.create({
  student: student._id,
  term,
  groupNumber: '1',
  status: 'Processed',
  processedAt: new Date(),
  courses: buildCourses(SUBJECTS, 0),
});

await StandardScheduleGroup.insertMany([
  groupDoc('1', 0), //  the student's own group      -> must NOT appear
  groupDoc('2', 1), //  same subjects                -> eligible
  groupDoc('3', 2), //  same subjects                -> eligible
  groupDoc('10', 3), // same subjects (tests 2 < 10 ordering) -> eligible
  groupDoc('4', 1, {
    subjects: [SUBJECTS[0], SUBJECTS[1], ['CSEN 102', 'Structured Programming', 3]],
  }), // different subject -> NOT eligible
  groupDoc('5', 1, { subjects: SUBJECTS.slice(0, 2) }), //  missing a subject  -> NOT eligible
  groupDoc('6', 1, { published: false }), //   not published -> NOT eligible
]);

console.log(`Seeded schedule for ${student.fullName} (${email}).`);
console.log(`DEV_USER_ID=${student._id}`);
console.log('Expected eligible groups for req 34: 2, 3, 10');
await mongoose.disconnect();
