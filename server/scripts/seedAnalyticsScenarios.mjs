/* global console */
// Feature 3 (Capacity & Demand Analytics) demo seed.
// Idempotent (safe to re-run): sets up an intentionally imbalanced set of offerings on the
// active term (one packed group, one underused group, a rarely used room B9.901, a course whose
// demand exceeds published seats, and slot-change request hotspots), plus an empty upcoming term
// for verifying empty states.
//
//   npm run seed:analytics --workspace=@guc-schedule/server
import dns from 'node:dns';
import mongoose from 'mongoose';
import { env } from '../src/config/env.js';
import AcademicTerm from '../src/models/AcademicTerm.js';
import Course from '../src/models/Course.js';
import CourseOffering from '../src/models/CourseOffering.js';
import Schedule from '../src/models/Schedule.js';
import SlotChangeRequest from '../src/models/SlotChangeRequest.js';
import StudentProfile from '../src/models/StudentProfile.js';
import User from '../src/models/User.js';

if (env.mongoDnsServers.length) dns.setServers(env.mongoDnsServers);
await mongoose.connect(env.mongoUri, { dbName: env.mongoDbName, serverSelectionTimeoutMS: 15000 });

try {
  const allTerms = await AcademicTerm.find({}).sort({ createdAt: -1 }).lean();
  const countsByTerm = new Map();
  for (const off of await CourseOffering.find({ published: true }).select('term').lean()) {
    const tid = String(off.term);
    countsByTerm.set(tid, (countsByTerm.get(tid) || 0) + 1);
  }
  const activeTerm = [...allTerms].sort((a, b) => {
    const activeDiff = (b.status === 'Active' ? 1 : 0) - (a.status === 'Active' ? 1 : 0);
    if (activeDiff !== 0) return activeDiff;
    return (countsByTerm.get(String(b._id)) || 0) - (countsByTerm.get(String(a._id)) || 0);
  })[0];

  if (!activeTerm) throw new Error('No academic term found. Run seed:dev first.');

  // Ensure a clean empty upcoming term exists so the Coordinator/Admin can also test the empty-term state.
  await AcademicTerm.updateOne(
    { academicYear: '2028/2029', season: 'Summer' },
    {
      $setOnInsert: {
        status: 'Upcoming',
        dates: {
          termStart: new Date('2029-06-15T00:00:00.000Z'),
          termEnd: new Date('2029-08-25T00:00:00.000Z'),
          advisingStart: new Date('2029-06-01T00:00:00.000Z'),
          advisingEnd: new Date('2029-06-14T00:00:00.000Z'),
        },
      },
    },
    { upsert: true },
  );

  // 1. Pick courses for Analytics scenarios (avoid removing capacity from Auto-Builder's Omar Khaled slots!)
  const courses = await Course.find({ code: { $in: ['CSEN 401', 'CSEN 501', 'DMET 501', 'CSEN 301', 'MATH 301'] } }).lean();
  const byCode = new Map(courses.map((c) => [c.code, c]));

  const imbalancedCourse = byCode.get('CSEN 401') || byCode.get('CSEN 501') || byCode.get('CSEN 301');
  const shortageCourse = byCode.get('CSEN 501') || byCode.get('DMET 501') || byCode.get('MATH 301');

  if (imbalancedCourse) {
    // Imbalanced groups: L1 packed (100% Full), T1 Almost full (98.3%), T2 empty/underused (5% in rarely used room B9.901)
    await CourseOffering.updateOne(
      { course: imbalancedCourse._id, term: activeTerm._id },
      {
        $set: {
          published: true,
          academicYear: activeTerm.academicYear,
          slots: [
            { componentType: 'lecture', groupNumber: 'L1', day: 'Saturday', startTime: '08:30', endTime: '10:00', location: 'H1', capacity: 120, assignedStudentsCount: 120 },
            { componentType: 'tutorial', groupNumber: 'T1', day: 'Sunday', startTime: '10:15', endTime: '11:45', location: 'C7.201', capacity: 60, assignedStudentsCount: 59 },
            { componentType: 'tutorial', groupNumber: 'T2', day: 'Wednesday', startTime: '12:00', endTime: '13:30', location: 'B9.901', capacity: 60, assignedStudentsCount: 3 },
            { componentType: 'lab', groupNumber: 'Lab1', day: 'Monday', startTime: '12:00', endTime: '13:30', location: 'C7.305', capacity: 30, assignedStudentsCount: 28 },
            { componentType: 'lab', groupNumber: 'Lab2', day: 'Tuesday', startTime: '13:45', endTime: '15:15', location: 'C7.305', capacity: 30, assignedStudentsCount: 4 },
          ],
        },
      },
      { upsert: true },
    );
  }

  if (shortageCourse && String(shortageCourse._id) !== String(imbalancedCourse?._id)) {
    // Deliberate seat shortage: small capacity while multiple advising students are eligible/need it
    await CourseOffering.updateOne(
      { course: shortageCourse._id, term: activeTerm._id },
      {
        $set: {
          published: true,
          academicYear: activeTerm.academicYear,
          slots: [
            { componentType: 'lecture', groupNumber: 'L1', day: 'Monday', startTime: '08:30', endTime: '10:00', location: 'H3', capacity: 2, assignedStudentsCount: 2 },
            { componentType: 'tutorial', groupNumber: 'T1', day: 'Tuesday', startTime: '10:15', endTime: '11:45', location: 'C5.102', capacity: 2, assignedStudentsCount: 2 },
            { componentType: 'lab', groupNumber: 'Lab1', day: 'Wednesday', startTime: '08:30', endTime: '10:00', location: 'C7.308', capacity: 2, assignedStudentsCount: 2 },
          ],
        },
      },
      { upsert: true },
    );
  }

  // 2. Seed realistic SlotChangeRequest hotspots on activeTerm so Request Hotspots & Recommendations populate
  const advisingStudents = await User.find({ role: 'advising-student', accountStatus: { $ne: 'inactive' } })
    .limit(5)
    .lean();
  const profiles = await StudentProfile.find({ user: { $in: advisingStudents.map((u) => u._id) } }).lean();
  const profileByUser = new Map(profiles.map((p) => [String(p.user), p]));
  const anySchedule = await Schedule.findOne({ term: activeTerm._id }).lean();

  if (imbalancedCourse && advisingStudents.length > 0) {
    const hotspotSpecs = [
      { idx: 0, status: 'Pending', note: 'Prefer T2 instead', approvedSlot: null },
      { idx: 1, status: 'Pending', note: 'Move me to T2 on Wednesday', approvedSlot: null },
      { idx: 2, status: 'Approved', note: 'Need Wednesday afternoon T2', approvedSlot: { type: 'tutorial', groupNumber: 'T2', day: 'Wednesday', startTime: '12:00', endTime: '13:30', room: 'B9.901' } },
      { idx: 3, status: 'Approved', note: 'Swap into T2', approvedSlot: { type: 'tutorial', groupNumber: 'T2', day: 'Wednesday', startTime: '12:00', endTime: '13:30', room: 'B9.901' } },
    ];

    for (const spec of hotspotSpecs) {
      const stu = advisingStudents[spec.idx % advisingStudents.length];
      const prof = profileByUser.get(String(stu._id));
      if (!prof) continue;
      const markerNote = `[Analytics Seed #${spec.idx + 1}] ${spec.note}`;
      await SlotChangeRequest.updateOne(
        { student: stu._id, term: activeTerm._id, courseCode: imbalancedCourse.code, preferenceNote: markerNote },
        {
          $set: {
            studentProfile: prof._id,
            schedule: anySchedule?._id || new mongoose.Types.ObjectId(),
            courseName: imbalancedCourse.name,
            componentType: 'tutorial',
            currentSlot: {
              type: 'tutorial',
              groupNumber: 'T1',
              day: 'Sunday',
              startTime: '10:15',
              endTime: '11:45',
              room: 'C7.201',
            },
            status: spec.status,
            response: spec.approvedSlot ? { approvedSlot: spec.approvedSlot, note: 'Approved in demo seed', respondedAt: new Date() } : { note: null, approvedSlot: null },
          },
        },
        { upsert: true },
      );
    }
  }

  console.log(
    `Seeded Analytics demo scenarios on ${activeTerm.season} ${activeTerm.academicYear}: ` +
      `imbalanced course (${imbalancedCourse?.code || 'n/a'}), shortage course (${shortageCourse?.code || 'n/a'}), ` +
      `rarely used room (B9.901), empty upcoming term (Summer 2028/2029), and slot-change hotspots.`,
  );
} finally {
  await mongoose.disconnect();
}
