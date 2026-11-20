// Test data for Req 88 (Advising Student views a Coordinator-approved extra-hours request).
// The request/approval flow (Reqs 83-87) is not built yet, so this script stands in for it: for the first N
// advising students (by email) that are allowed extra hours (not on probation, have an advisor) it creates
//   - one Coordinator-APPROVED request (Awaiting Payment Choice) -> visible on the student's page
//   - for the first student only: one more APPROVED request already deferred to the next installment,
//     plus a PENDING and a REJECTED request -> the pending/rejected ones must NOT be visible (Req 88 filter)
// Prices follow Req 83: repeated-course hours EGP 1,000, new-course hours EGP 800.
// Only requests tagged with the SEED note are ever deleted, so re-running is safe and touches nothing else.
//
//   node scripts/seedExtraHoursRequests.mjs                       # dry run: prints the plan
//   node scripts/seedExtraHoursRequests.mjs --apply               # writes it
//   node scripts/seedExtraHoursRequests.mjs --apply --limit=3     # number of students (default 4)
//   node scripts/seedExtraHoursRequests.mjs --apply --clean       # only removes the seeded requests
import dns from 'node:dns';
import mongoose from 'mongoose';
import { env } from '../src/config/env.js';
import AcademicTerm from '../src/models/AcademicTerm.js';
import Course from '../src/models/Course.js';
import ExtraHoursRequest from '../src/models/ExtraHoursRequest.js';
import StudentProfile from '../src/models/StudentProfile.js';
import User from '../src/models/User.js';
import CourseRecord from '../src/models/view_advisor_failed_unattended_courses_course_record_model.js';
import {
  COORDINATOR_DECISIONS,
  EXTRA_HOURS_STATUSES,
  MAX_TOTAL_HOURS,
  SETTLEMENT_STATUSES,
  pricePerHourFor,
} from '../src/constants/extraHours.js';

const apply = process.argv.includes('--apply');
const cleanOnly = process.argv.includes('--clean');
const limitArg = process.argv.find((arg) => arg.startsWith('--limit='));
const LIMIT = limitArg ? Math.max(1, Number(limitArg.split('=')[1]) || 4) : 4;
const TAG = 'SEED: req88 extra-hours test request';
const STANDARD_ALLOWANCE = 30; // assumption used only for the seeded eligibility notes

const lineItem = (course, isRepeated, creditHours = course.creditHours) => {
  const pricePerHour = pricePerHourFor(isRepeated);
  return { course: course._id, code: course.code, name: course.name, creditHours, isRepeated, pricePerHour, subtotal: creditHours * pricePerHour };
};

const totals = (courses) => ({
  totalHours: courses.reduce((sum, item) => sum + item.creditHours, 0),
  totalCost: courses.reduce((sum, item) => sum + item.subtotal, 0),
});

function eligibility(profile, totalHours, graduatingWithinYear) {
  const limit = graduatingWithinYear ? MAX_TOTAL_HOURS : STANDARD_ALLOWANCE + 3;
  return [
    { rule: 'Not on academic probation', passed: profile.academicStanding !== 'Probation', detail: `Standing: ${profile.academicStanding || 'Good Standing'}` },
    { rule: `Total hours do not exceed ${MAX_TOTAL_HOURS}`, passed: STANDARD_ALLOWANCE + totalHours <= MAX_TOTAL_HOURS, detail: `${STANDARD_ALLOWANCE} + ${totalHours} = ${STANDARD_ALLOWANCE + totalHours}` },
    {
      rule: graduatingWithinYear ? 'Graduating within one year: up to the 34-hour maximum' : 'Not graduating within one year: at most 3 hours above the allowance',
      passed: STANDARD_ALLOWANCE + totalHours <= limit,
      detail: `Limit ${limit} hours`,
    },
  ];
}

// Repeated courses come from the student's failed course records; new courses from the catalogue.
async function pickCourses(profile, { graduatingWithinYear, exclude = new Set() }) {
  const failedRecords = await CourseRecord.find({ student: profile._id, mandatoryReasons: 'failed' }).populate({ path: 'course', model: Course }).lean();
  const repeated = failedRecords.map((record) => record.course).filter((course) => course?.creditHours && !exclude.has(String(course._id)));
  const maxHours = graduatingWithinYear ? MAX_TOTAL_HOURS - STANDARD_ALLOWANCE : 3;

  const items = [];
  let used = 0;
  const take = (course, isRepeated) => {
    // Never charge more hours than the rule allows; a course larger than the remaining room counts the room left.
    const hours = Math.min(course.creditHours, maxHours - used);
    if (hours <= 0 || exclude.has(String(course._id))) return;
    items.push(lineItem(course, isRepeated, hours));
    exclude.add(String(course._id));
    used += hours;
  };

  if (repeated[0]) take(repeated[0], true);
  if (used < maxHours) {
    const candidates = await Course.find({ creditHours: { $gte: 2, $lte: maxHours }, _id: { $nin: [...exclude] } })
      .sort({ creditHours: 1, code: 1 })
      .limit(20)
      .lean();
    const humanity = candidates.find((course) => course.courseType === 'huma') || candidates[0];
    if (humanity) take(humanity, false);
    if (graduatingWithinYear && used < maxHours) {
      const next = candidates.find((course) => !exclude.has(String(course._id)));
      if (next) take(next, false);
    }
  }
  return items;
}

async function buildRequests(profile, user, coordinator, term, isFirst) {
  const graduatingWithinYear = Number(profile.currentSemester) >= 8;
  const exclude = new Set();
  const base = {
    student: user._id,
    studentProfile: profile._id,
    advisor: profile.advisor,
    term: term?._id ?? null,
    standardAllowance: STANDARD_ALLOWANCE,
    graduatingWithinYear,
    advisorNote: TAG,
  };
  const approvedFields = (note, status, settlementOption, settlementStatus, daysAgo) => ({
    coordinatorDecision: COORDINATOR_DECISIONS.APPROVED,
    coordinatorNote: note,
    decidedBy: coordinator?._id ?? null,
    decidedAt: new Date(Date.now() - daysAgo * 86400000),
    status,
    settlementOption,
    settlementStatus,
  });
  const make = async (fields) => {
    const courses = await pickCourses(profile, { graduatingWithinYear, exclude });
    if (courses.length === 0) return null;
    const sums = totals(courses);
    return { ...base, courses, ...sums, eligibilityChecks: eligibility(profile, sums.totalHours, graduatingWithinYear), ...fields };
  };

  const requests = [
    await make(approvedFields('Approved: eligibility confirmed, please choose how to settle.', EXTRA_HOURS_STATUSES.AWAITING_PAYMENT_CHOICE, null, SETTLEMENT_STATUSES.UNSETTLED, 1)),
  ];
  if (isFirst) {
    requests.push(
      await make(approvedFields('Approved for the previous term.', EXTRA_HOURS_STATUSES.DEFERRED, 'next_installment', SETTLEMENT_STATUSES.DEFERRED, 40)),
      await make({ coordinatorDecision: COORDINATOR_DECISIONS.PENDING, status: EXTRA_HOURS_STATUSES.PENDING_APPROVAL }),
      await make({
        coordinatorDecision: COORDINATOR_DECISIONS.REJECTED,
        coordinatorNote: 'Rejected: exceeds the allowed hours.',
        decidedBy: coordinator?._id ?? null,
        decidedAt: new Date(Date.now() - 3 * 86400000),
        status: EXTRA_HOURS_STATUSES.REJECTED,
      }),
    );
  }
  return requests.filter(Boolean);
}

async function main() {
  if (env.mongoDnsServers.length) dns.setServers(env.mongoDnsServers);
  await mongoose.connect(env.mongoUri, { dbName: env.mongoDbName, serverSelectionTimeoutMS: 15000 });
  console.log(`Connected to database "${env.mongoDbName}". Mode: ${apply ? 'APPLY' : 'DRY RUN (add --apply to write)'}`);

  const existing = await ExtraHoursRequest.countDocuments({ advisorNote: TAG });
  console.log(`Previously seeded requests found: ${existing}${apply ? ' (removing)' : ''}`);
  if (apply) await ExtraHoursRequest.deleteMany({ advisorNote: TAG });
  if (cleanOnly) return;

  const [coordinator, term] = await Promise.all([
    User.findOne({ role: 'coordinator', accountStatus: 'active' }).sort({ email: 1 }).lean(),
    AcademicTerm.findOne({}).sort({ status: 1, updatedAt: -1 }).lean(),
  ]);

  const profiles = await StudentProfile.find({ studentType: /advising/i, advisor: { $ne: null }, academicStanding: { $ne: 'Probation' } }).lean();
  const users = await User.find({ _id: { $in: profiles.map((profile) => profile.user) }, accountStatus: 'active' }).select('fullName email').lean();
  const userById = new Map(users.map((user) => [String(user._id), user]));
  const targets = profiles
    .filter((profile) => userById.has(String(profile.user)))
    .sort((a, b) => userById.get(String(a.user)).email.localeCompare(userById.get(String(b.user)).email))
    .slice(0, LIMIT);

  if (targets.length === 0) {
    console.log('No eligible advising students (active, has an advisor, not on probation). Run the dev seed first.');
    return;
  }

  for (const [index, profile] of targets.entries()) {
    const user = userById.get(String(profile.user));
    const requests = await buildRequests(profile, user, coordinator, term, index === 0);
    console.log(`\n${user.email} (${profile.studentId}, semester ${profile.currentSemester})`);
    for (const request of requests) {
      const items = request.courses.map((c) => `${c.code} ${c.creditHours}h x ${c.pricePerHour}${c.isRepeated ? ' (repeated)' : ''}`).join(', ');
      console.log(`  - ${request.coordinatorDecision.padEnd(8)} ${request.status.padEnd(28)} ${items} = EGP ${request.totalCost}`);
    }
    if (apply && requests.length) await ExtraHoursRequest.insertMany(requests);
  }
  console.log(apply ? '\nDone. Log in as one of the students above (seed password: password123) and open "Extra Hours".' : '\nDry run only.');
}

main()
  .catch((error) => {
    console.error('Seeding extra-hours requests failed:', error.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
