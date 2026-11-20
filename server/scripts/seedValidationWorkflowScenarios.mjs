// Test data for Reqs 79-82 (validation, mark ready, process, reopen).
// Rebuilds the draft schedule of the first 8 advising students (by email) into named scenarios, so every
// requirement can be tried from the UI. It changes existing data, so read what it touches:
//   - for those 8 students only: their Schedule(s), student-facing schedule copy, workflow actions and
//     pending request types are removed/reset (seats they held in real offerings are released first)
//   - it creates tagged "SEED 9xx" courses/offerings (large capacity, never real seats) used by the scenarios
//   - it never touches other students, real offerings or real courses
// Safe to re-run: the 8 students are reset to the scenarios each time.
//
//   npm run seed:validation-scenarios --workspace=@guc-schedule/server              # dry run: prints the plan
//   npm run seed:validation-scenarios --workspace=@guc-schedule/server -- --apply   # writes it
import dns from 'node:dns';
import mongoose from 'mongoose';
import { env } from '../src/config/env.js';
import AcademicTerm from '../src/models/AcademicTerm.js';
import Course from '../src/models/Course.js';
import CourseOffering from '../src/models/CourseOffering.js';
import Schedule from '../src/models/Schedule.js';
import StudentProfile from '../src/models/StudentProfile.js';
import StudentSchedule from '../src/models/StudentSchedule.js';
import WorkflowAction from '../src/models/WorkflowAction.js';
import CourseRecord from '../src/models/view_advisor_failed_unattended_courses_course_record_model.js';
import { markReady, processSchedule } from '../src/services/scheduleWorkflowService.js';
import { refreshWorkflowStatus } from '../src/services/workflowStatusService.js';

const apply = process.argv.includes('--apply');
const SEED_TERM = { academicYear: '2026/2027', season: 'Spring' };
const TAG = 'SEED: validation workflow test course';

// code -> { credits, published, slots: [[type, day, start, end, capacity, assigned]] }
const L = (day, start, end, capacity = 200, assigned = 0) => ['lecture', day, start, end, capacity, assigned];
const T = (day, start, end) => ['tutorial', day, start, end, 200, 0];
const B = (day, start, end) => ['lab', day, start, end, 200, 0];
const COURSES = {
  'SEED 900': { credits: 3 }, // prerequisite nobody has passed (no offering)
  'SEED 906': { credits: 6 }, // mandatory (failed) course (no offering)
  'SEED 910': { credits: 6, slots: [L('Saturday', '08:30', '10:00'), T('Saturday', '10:15', '11:45'), B('Sunday', '08:30', '10:00')] },
  'SEED 911': { credits: 6, slots: [L('Monday', '08:30', '10:00'), T('Monday', '10:15', '11:45')] },
  'SEED 912': { credits: 6, slots: [L('Tuesday', '08:30', '10:00')] },
  'SEED 913': { credits: 6, slots: [L('Wednesday', '12:00', '13:30')] },
  'SEED 914': { credits: 6, slots: [L('Friday', '08:30', '10:00')] }, // gets unpublished after "ready"
  'SEED 901': { credits: 6, published: false, slots: [L('Thursday', '08:30', '10:00')] }, // unpublished offering
  'SEED 902': { credits: 6, prerequisites: ['SEED 900'], slots: [L('Thursday', '10:15', '11:45')] }, // unmet prerequisite
  'SEED 903': { credits: 6, slots: [L('Thursday', '12:00', '13:30', 5, 6)] }, // overbooked: 6 / 5
  'SEED 904': { credits: 6, slots: [L('Monday', '09:00', '10:30')] }, // clashes with SEED 911 lecture
};
const ALL = (code) => ({ code, types: ['lecture', 'tutorial', 'lab'] });

// scenario -> what is held: [{ code, types }] (types = slot types assigned from that offering)
const VALID = [ALL('SEED 910'), ALL('SEED 911'), ALL('SEED 912')]; // 18 credit hours, no issues
const SCENARIOS = [
  { key: 'valid-draft', note: 'Draft, no issues. Req 79 "no issues"; Req 80 Mark Ready works.', held: VALID },
  {
    key: 'all-issues',
    note: 'Draft with every issue type (mandatory, missing slots, prerequisite, unpublished, clash, capacity, credit hours). Req 79; Req 80 refused.',
    held: [{ code: 'SEED 911', types: ['lecture'] }, { code: 'SEED 904', types: ['lecture'] }, { code: 'SEED 901', types: ['lecture'] }, { code: 'SEED 902', types: ['lecture'] }, { code: 'SEED 903', types: ['lecture'] }, { code: 'SEED 913', types: ['lecture'] }],
    mandatory: 'SEED 906',
  },
  { key: 'warning-only', note: 'Draft with only a non-blocking credit-hours warning (6 credit hours). Req 80 Mark Ready works.', held: [{ code: 'SEED 912', types: ['lecture'] }] },
  { key: 'ready-to-process', note: 'Ready for Student Review and valid. Req 81 Process works; Req 82 Reopen refused (not processed).', held: VALID, to: 'ready' },
  { key: 'ready-pending-slot-change', note: 'Ready, student has a pending "Slot Change" request. Req 81 Process refused.', held: VALID, to: 'ready', pending: ['Slot Change'] },
  { key: 'ready-unresolved-extra-hours', note: 'Ready, student has an unresolved "Extra Hours" approval/payment. Req 81 Process refused.', held: VALID, to: 'ready', pending: ['Extra Hours'] },
  { key: 'ready-then-invalid', note: 'Ready, but SEED 914 became unpublished afterwards. Req 81 Process refused with the issue.', held: [ALL('SEED 910'), ALL('SEED 911'), { code: 'SEED 914', types: ['lecture'] }], to: 'ready', unpublish: 'SEED 914' },
  { key: 'processed', note: 'Processed. Req 82 Reopen (reason required) returns it to Draft; the student sees it read-only.', held: VALID, to: 'processed' },
];

if (env.mongoDnsServers.length) dns.setServers(env.mongoDnsServers);
await mongoose.connect(env.mongoUri, { dbName: env.mongoDbName, serverSelectionTimeoutMS: 15000 });

try {
  const term =
    (await AcademicTerm.findOne(SEED_TERM).lean()) || (await AcademicTerm.findOne().sort({ createdAt: -1 }).lean());
  if (!term) throw new Error('No academic term found. Run the dev seed first.');

  const profiles = (await StudentProfile.find({ studentType: 'Advising Student' }).populate('user', 'email fullName').lean())
    .filter((profile) => profile.user)
    .sort((a, b) => a.user.email.localeCompare(b.user.email))
    .slice(0, SCENARIOS.length);
  if (profiles.length < SCENARIOS.length) {
    throw new Error(`Need ${SCENARIOS.length} advising students, found ${profiles.length}. Run the dev seed first.`);
  }

  console.info(`${apply ? 'APPLY' : 'DRY RUN'}: term ${term.season} ${term.academicYear}`);
  profiles.forEach((profile, index) => {
    console.info(`  ${profile.user.email}  ->  [${SCENARIOS[index].key}] ${SCENARIOS[index].note}`);
  });
  if (!apply) {
    console.info('\nDry run only. Re-run with --apply to reset these students and create the SEED 9xx courses.');
  } else {
    const profileIds = profiles.map((profile) => profile._id);

    // 1. Reset the 8 students: release the seats they hold in real offerings, then remove their schedules.
    const oldSchedules = await Schedule.find({ student: { $in: profileIds } }).lean();
    for (const schedule of oldSchedules) {
      for (const entry of schedule.entries || []) {
        for (const slotId of entry.assignedSlots || []) {
          await CourseOffering.updateOne(
            { _id: entry.courseOffering, slots: { $elemMatch: { _id: slotId, assignedStudentsCount: { $gt: 0 } } } },
            { $inc: { 'slots.$.assignedStudentsCount': -1 } },
          );
        }
      }
    }
    await Schedule.deleteMany({ student: { $in: profileIds } });
    await StudentSchedule.deleteMany({ studentProfile: { $in: profileIds } });
    await WorkflowAction.deleteMany({ studentProfile: { $in: profileIds } });
    await StudentProfile.updateMany({ _id: { $in: profileIds } }, { $set: { pendingRequestTypes: [] } });

    // 2. Tagged seed courses and offerings (recreated each run, so seat counters start clean).
    const courseByCode = {};
    for (const [code, spec] of Object.entries(COURSES)) {
      courseByCode[code] = await Course.findOneAndUpdate(
        { codeKey: code.toLowerCase() },
        {
          code, codeKey: code.toLowerCase(), name: `${code} (validation test)`, creditHours: spec.credits,
          prerequisites: spec.prerequisites || [], description: TAG,
        },
        { upsert: true, new: true, setDefaultsOnInsert: true },
      ).lean();
    }
    const seedCourseIds = Object.values(courseByCode).map((course) => course._id);
    await CourseRecord.deleteMany({ course: { $in: seedCourseIds } });
    await CourseOffering.deleteMany({ course: { $in: seedCourseIds } });
    const offeringByCode = {};
    for (const [code, spec] of Object.entries(COURSES)) {
      if (!spec.slots) continue;
      offeringByCode[code] = await CourseOffering.create({
        course: courseByCode[code]._id,
        term: term._id,
        published: spec.published !== false,
        slots: spec.slots.map(([type, day, startTime, endTime, capacity, assigned]) => ({
          componentType: type, groupNumber: '1', day, startTime, endTime, location: 'SEED', capacity, assignedStudentsCount: assigned,
        })),
      });
    }

    // Real mandatory-course records (failed/unattended) would make every "valid" draft report missing mandatory
    // courses. They are marked as approved removals for these 8 students (the existing Req 70 mechanism);
    // no record is deleted. Only SEED 906 stays mandatory, for the all-issues student.
    for (const profile of profiles) {
      const records = await CourseRecord.find({ student: profile._id, 'mandatoryReasons.0': { $exists: true } }).select('course').lean();
      const courseIds = [...new Set(records.map((record) => String(record.course)))].map((id) => new mongoose.Types.ObjectId(id));
      if (courseIds.length) {
        await StudentProfile.collection.updateOne(
          { _id: profile._id },
          { $addToSet: { approvedMandatoryCourseRemovals: { $each: courseIds } } },
        );
      }
    }

    // 3. Draft schedules per scenario (seats are taken for every held slot), then walk them to their status.
    for (const [index, profile] of profiles.entries()) {
      const scenario = SCENARIOS[index];
      const entries = [];
      for (const { code: courseCode, types } of scenario.held) {
        const offering = offeringByCode[courseCode];
        const slots = offering.slots.filter((slot) => types.includes(slot.componentType));
        entries.push({ courseOffering: offering._id, assignedSlots: slots.map((slot) => slot._id) });
        for (const slot of slots) {
          // SEED 903 is deliberately overbooked already (6 / 5); the others take a real seat.
          if (courseCode !== 'SEED 903') {
            await CourseOffering.updateOne({ _id: offering._id, 'slots._id': slot._id }, { $inc: { 'slots.$.assignedStudentsCount': 1 } });
          }
        }
      }
      await Schedule.create({ student: profile._id, term: term._id, status: 'draft', entries });
      if (scenario.mandatory) {
        await CourseRecord.create({
          student: profile._id, course: courseByCode[scenario.mandatory]._id, term: term._id,
          attemptType: 'regular', gradePercentage: 30, mandatoryReasons: ['failed'],
        });
      }
    }
    await refreshWorkflowStatus(profileIds);

    for (const [index, profile] of profiles.entries()) {
      const scenario = SCENARIOS[index];
      const userId = String(profile.user._id);
      if (scenario.to === 'ready' || scenario.to === 'processed') await markReady(userId, null);
      if (scenario.to === 'processed') await processSchedule(userId, null);
      if (scenario.pending) await StudentProfile.updateOne({ _id: profile._id }, { $set: { pendingRequestTypes: scenario.pending } });
      if (scenario.unpublish) await CourseOffering.updateOne({ _id: offeringByCode[scenario.unpublish]._id }, { $set: { published: false } });
    }
    console.info('\nDone. Log in as an advisor (or coordinator) and open each student above (Advisees -> student -> Validate schedule).');
  }
} finally {
  await mongoose.disconnect();
}

