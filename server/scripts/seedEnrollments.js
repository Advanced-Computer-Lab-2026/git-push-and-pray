import 'dotenv/config';
import mongoose from 'mongoose';
import User from '../models/User.js';
import Course from '../models/Course.js';
import AcademicTerm from '../models/AcademicTerm.js';
import Enrollment from '../models/Enrollment.js';

await mongoose.connect(process.env.MONGODB_URI, { dbName: 'test' });

// Test registrations: student email, course code, term, group number
const rows = [
  { email: 'alice@student.guc.edu.eg', courseCode: 'CSEN 202', season: 'Spring', year: '2025/2026', groupNumber: 1 },
  { email: 'alice@student.guc.edu.eg', courseCode: 'CSEN 902', season: 'Spring', year: '2025/2026', groupNumber: 1 },
  { email: 'bob@student.guc.edu.eg',   courseCode: 'CSEN 202', season: 'Spring', year: '2025/2026', groupNumber: 2 },
];

for (const r of rows) {
  const student = await User.findOne({ email: r.email });
  const course = await Course.findOne({ code: r.courseCode });
  const term = await AcademicTerm.findOne({ season: r.season, academicYear: r.year });

  if (!student || !course || !term) {
    console.warn(`Skipped ${r.email} / ${r.courseCode}: missing student, course, or term`);
    continue;
  }

  // Insert only if this registration doesn't exist yet
  await Enrollment.updateOne(
    { student: student._id, course: course._id, term: term._id },
    { $setOnInsert: { student: student._id, course: course._id, term: term._id, groupNumber: r.groupNumber, status: 'registered' } },
    { upsert: true }
  );
  console.log(`OK: ${r.email} -> ${r.courseCode} group ${r.groupNumber}`);
}

await mongoose.disconnect();