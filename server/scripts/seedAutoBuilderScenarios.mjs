/* global console */
// Feature 1 (Smart Schedule Auto-Builder) demo seed.
// Idempotent (safe to re-run): sets up omar.khaled@student.guc.edu.eg (55-10003) with
// mandatory failed course(s), 6+ eligible courses, ranked preferences ("Saturday off",
// "avoid before 10:00"), and a draft schedule whose first slots would naively clash/violate.
//
//   npm run seed:autobuilder --workspace=@guc-schedule/server
import dns from 'node:dns';
import mongoose from 'mongoose';
import { env } from '../src/config/env.js';
import AcademicTerm from '../src/models/AcademicTerm.js';
import Course from '../src/models/Course.js';
import CourseOffering from '../src/models/CourseOffering.js';
import Enrollment from '../src/models/Enrollment.js';
import Schedule from '../src/models/Schedule.js';
import StudentProfile from '../src/models/StudentProfile.js';
import StudentSchedulingPreference from '../src/models/StudentSchedulingPreference.js';
import User from '../src/models/User.js';
import SchedulingPreference from '../src/models/view_advisor_schedule_model.js';
import CourseRecord from '../src/models/view_advisor_failed_unattended_courses_course_record_model.js';

if (env.mongoDnsServers.length) dns.setServers(env.mongoDnsServers);
await mongoose.connect(env.mongoUri, { dbName: env.mongoDbName, serverSelectionTimeoutMS: 15000 });

try {
  const allTerms = await AcademicTerm.find({}).sort({ createdAt: -1 }).lean();
  const countsByTerm = new Map();
  for (const off of await CourseOffering.find({ published: true }).select('term').lean()) {
    const tid = String(off.term);
    countsByTerm.set(tid, (countsByTerm.get(tid) || 0) + 1);
  }
  const hasAnyActive = allTerms.some((t) => t.status === 'Active');
  const sortedTerms = [...allTerms].sort((a, b) => {
    const activeDiff = (b.status === 'Active' ? 1 : 0) - (a.status === 'Active' ? 1 : 0);
    if (activeDiff !== 0) return activeDiff;
    return (countsByTerm.get(String(b._id)) || 0) - (countsByTerm.get(String(a._id)) || 0);
  });
  const activeTerm = sortedTerms[0];
  if (!activeTerm) throw new Error('No academic term found. Run seed:dev first.');
  if (!hasAnyActive) {
    await AcademicTerm.updateOne({ _id: activeTerm._id }, { $set: { status: 'Active' } });
  }

  const user = await User.findOne({ email: 'omar.khaled@student.guc.edu.eg', role: 'advising-student' });
  const profile = user && (await StudentProfile.findOne({ user: user._id }));
  if (!user || !profile) throw new Error('omar.khaled@student.guc.edu.eg not found. Run seed:dev first.');

  // Ensure semester 5 so 6+ courses across semesters 1–5 are eligible.
  if (profile.currentSemester < 5) {
    await StudentProfile.updateOne({ _id: profile._id }, { $set: { currentSemester: 5 } });
  }

  const pastTerm = await AcademicTerm.findOne({ status: 'Completed' }).sort({ createdAt: -1 }) || activeTerm;
  const allCourses = await Course.find({}).lean();
  const byCode = new Map(allCourses.map((c) => [c.code, c]));

  // Pass semesters 1-2 foundation courses so 6+ upper courses are eligible
  for (const code of ['CSEN 102', 'CSEN 202', 'MATH 103', 'MATH 203', 'PHYS 101', 'PHYS 202', 'ELCT 201', 'ENGD 301', 'CHEMt 102', 'EDPT 201']) {
    const course = byCode.get(code);
    if (!course) continue;
    await Enrollment.updateOne(
      { student: user._id, course: course._id, term: pastTerm._id },
      { $set: { status: 'completed', grade: 'B+' }, $setOnInsert: { groupNumber: 1 } },
      { upsert: true },
    );
  }

  // Mark CSEN 301 as mandatory failed
  const csen301 = byCode.get('CSEN 301');
  if (csen301) {
    await CourseRecord.updateOne(
      { student: profile._id, course: csen301._id, term: pastTerm._id, attemptType: 'regular' },
      { $set: { gradePercentage: 38, mandatoryReasons: ['failed'] } },
      { upsert: true },
    );
  }

  // Ranked preferences: Priority 1 Saturday off, Priority 2 Avoid 08:30–10:00 (before 10:00), Priority 3 Prefer Sunday/Tuesday 10:15–15:15
  const rankedPrefs = [
    { priority: 1, desiredDaysOff: ['Saturday'], preferredDays: [], preferredTimeRanges: [], preferredGroups: [], avoidedDays: [], avoidedTimeRanges: [], note: 'Saturday off preferred' },
    { priority: 2, desiredDaysOff: [], avoidedDays: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday'], avoidedTimeRanges: [{ start: '08:30', end: '10:00' }], preferredDays: [], preferredTimeRanges: [], preferredGroups: [], note: 'Avoid 08:30 morning slots' },
    { priority: 3, desiredDaysOff: [], preferredDays: ['Sunday', 'Tuesday'], preferredTimeRanges: [{ start: '10:15', end: '15:15' }], avoidedDays: [], avoidedTimeRanges: [], preferredGroups: [] },
  ];

  await SchedulingPreference.updateOne(
    { student: profile._id, term: activeTerm._id },
    { $set: { preferences: rankedPrefs } },
    { upsert: true },
  );
  await StudentSchedulingPreference.updateOne(
    { student: user._id },
    {
      $set: {
        status: 'submitted',
        desiredDaysOff: [{ label: 'Saturday', priority: 1 }],
        preferredSlots: [
          { dayOfWeek: 'Sunday', startTime: '08:30', endTime: '10:00', isAvailable: false, priority: 2 },
          { dayOfWeek: 'Monday', startTime: '08:30', endTime: '10:00', isAvailable: false, priority: 2 },
          { dayOfWeek: 'Tuesday', startTime: '08:30', endTime: '10:00', isAvailable: false, priority: 2 },
          { dayOfWeek: 'Sunday', startTime: '10:15', endTime: '11:45', isAvailable: true, priority: 3 },
        ],
        notes: 'Saturday off and avoid before 10:00',
      },
    },
    { upsert: true },
  );

  // Pick draft offerings from activeTerm (CSEN 301 + MATH 301 + ELCT 301) and reset assigned slots for clean Auto-Builder demo
  const draftCodes = ['CSEN 301', 'MATH 301', 'ELCT 301'];
  const draftCourseIds = draftCodes.map((code) => byCode.get(code)?._id).filter(Boolean);
  const draftOfferings = await CourseOffering.find({
    term: activeTerm._id,
    course: { $in: draftCourseIds },
    published: true,
  }).lean();

  if (draftOfferings.length > 0) {
    await Schedule.updateOne(
      { student: profile._id, term: activeTerm._id },
      {
        $set: {
          status: 'draft',
          mandatoryCourses: csen301 ? [csen301._id] : [],
          entries: draftOfferings.map((off) => ({
            courseOffering: off._id,
            isMandatory: Boolean(csen301 && String(off.course) === String(csen301._id)),
            assignedSlots: [],
          })),
        },
        $setOnInsert: { __v: 0 },
      },
      { upsert: true },
    );
  }

  console.log(
    `Seeded Auto-Builder scenario for ${user.email} (${profile.studentId}): ` +
      `${draftOfferings.length} draft offerings ready, ranked preferences ("Saturday off", "avoid before 10:00").`,
  );
} finally {
  await mongoose.disconnect();
}
