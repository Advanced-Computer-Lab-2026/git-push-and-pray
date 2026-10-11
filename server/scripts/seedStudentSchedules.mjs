// Req 31 test data: every seeded Normal Student gets a processed weekly schedule, created with the
// Req 30 mechanism (a published standard schedule template + assignStudent), and the advising
// students cover every visibility state. Safe to re-run: students who already have a processed
// schedule are skipped, templates are reused, nothing is deleted.
//
// Seed term: Spring 2026/2027, the term the dev seed (seedDevData) creates the cohort offerings for.
//
// What it does, in order:
//  1. Seed-data fix: tutorial groups created by the dev seed held 40 seats, but Req 30 allows one
//     study group per lecture group, so CS semester 2/3/5/6 could never seat all their students.
//     Those tutorials are raised to 60 seats (the dev seed now uses 60 too).
//  2. Cohorts with students but no offering at all (CS semester 10) get their curriculum-sheet
//     courses offered, through the normal offering service.
//  3. For every cohort, one published template per lecture group (createTemplate + publish via
//     updateTemplate, so every Req 28-30 rule is validated). Existing published templates are reused;
//     unpublished ones belong to someone else and are left alone.
//  4. Every active normal student without a processed schedule is assigned with assignStudent()
//     (Req 30), which writes the group assignment, the processed schedule and the workflow action.
//     Inactive accounts cannot be assigned (Req 30 refuses them) and are listed.
//  5. Advising students: there is no advisor draft-building feature yet (later sprint), so one
//     schedule per state is written from real offerings, matching each student's Req 6 status:
//     Draft (incomplete, hidden from the student), Ready for Student Review, Processed.
//     nour.ibrahim (Not Started) keeps no schedule, to show the empty state.
//
//   npm run seed:schedules --workspace=@guc-schedule/server              # dry run: prints the plan
//   npm run seed:schedules --workspace=@guc-schedule/server -- --apply   # writes it
import dns from 'node:dns';
import fs from 'node:fs';
import mongoose from 'mongoose';
import { env } from '../src/config/env.js';
import AcademicTerm from '../src/models/AcademicTerm.js';
import Course from '../src/models/Course.js';
import CourseOffering from '../src/models/CourseOffering.js';
import ScheduleTemplate from '../src/models/ScheduleTemplate.js';
import StudentProfile from '../src/models/StudentProfile.js';
import StudentSchedule from '../src/models/StudentSchedule.js';
import User from '../src/models/User.js';
import { offeringService } from '../src/services/offeringService.js';
import {
  assignStudent,
  courseFitsCohort,
  createTemplate,
  groupNumberOf,
  lectureGroupForTutorial,
  slotsOverlap,
  updateTemplate,
} from '../src/services/scheduleTemplateService.js';

const apply = process.argv.includes('--apply');
const TERM = { academicYear: '2026/2027', season: 'Spring' };
const OLD_TUTORIAL_CAPACITY = 40;
const TUTORIAL_CAPACITY = 60;
const COORDINATOR_EMAIL = 'seed.coordinator@guc.edu.eg';
const ADVISING_STATES = [
  { email: 'ahmed.hassan@student.guc.edu.eg', status: 'Draft', maxCourses: 2 },
  { email: 'salma.youssef@student.guc.edu.eg', status: 'Ready for Student Review', maxCourses: 5 },
  { email: 'youssef.ali@student.guc.edu.eg', status: 'Processed', maxCourses: 5 },
];
// Layout for courses offered here because their cohort had none (one lecture group).
const PERIODS = [['08:30', '10:00'], ['10:15', '11:45'], ['12:00', '13:30'], ['13:45', '15:15']];
const DAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday'];

const report = { capacity: '', offerings: [], templates: [], assigned: {}, skipped: [], advising: [] };
const curriculum = JSON.parse(fs.readFileSync(new URL('../src/utils/curriculumData.json', import.meta.url), 'utf8'));

const sessionsOf = (offering, type, number) =>
  offering.slots.filter((slot) => slot.componentType === type && groupNumberOf(slot.groupNumber) === number);
const groupNumbers = (offering, type) =>
  [...new Set(offering.slots.filter((slot) => slot.componentType === type).map((slot) => groupNumberOf(slot.groupNumber)))]
    .filter((number) => number !== null)
    .sort((a, b) => a - b);
const clashes = (slots, chosen) => slots.some((slot) => chosen.some((other) => slotsOverlap(slot, other)));

// 1. Seed-data fix for tutorial capacity.
async function raiseTutorialCapacity(term) {
  const offerings = await CourseOffering.find({ term: term._id, 'slots.componentType': 'tutorial' });
  let slots = 0;
  for (const offering of offerings) {
    let changed = false;
    for (const slot of offering.slots) {
      if (slot.componentType === 'tutorial' && slot.capacity === OLD_TUTORIAL_CAPACITY && /^C7\./.test(slot.location)) {
        slot.capacity = TUTORIAL_CAPACITY;
        changed = true;
        slots += 1;
      }
    }
    if (changed && apply) await offering.save();
  }
  report.capacity = `${slots} dev-seed tutorial slot(s) ${apply ? 'raised' : 'to raise'} from ${OLD_TUTORIAL_CAPACITY} to ${TUTORIAL_CAPACITY} seats`;
}

async function cohortOfferings(term, major, semester) {
  const offerings = await CourseOffering.find({ term: term._id, published: true })
    .populate('course', 'code name creditHours major recommendedSemester courseType additionalCohorts');
  return offerings
    .filter((offering) => offering.course && offering.course.courseType !== 'elective' && courseFitsCohort(offering, major, semester))
    .sort((a, b) => a.course.code.localeCompare(b.course.code));
}

// 2. Offer the curriculum courses of a cohort that has no offering at all (one lecture group).
async function offerCohortCourses(term, major, semester) {
  const entries = curriculum.filter((course) => course.recommendedSemester === semester && [major, 'All'].includes(course.major));
  let day = 0;
  for (const entry of entries) {
    const course = await Course.findOne({ codeKey: entry.code.trim().replace(/\s+/g, ' ').toLowerCase() });
    if (!course) {
      report.skipped.push(`offer ${entry.code}: course not in the catalogue`);
      continue;
    }
    if (await CourseOffering.exists({ course: course._id, term: term._id })) continue;
    const code = entry.code.replace(/\s+/g, '');
    const slots = [];
    if (entry.lectureHours > 0) {
      slots.push({ componentType: 'lecture', groupNumber: 'L1', day: DAYS[day], startTime: PERIODS[0][0], endTime: PERIODS[0][1], location: `H.${code}.L1`, capacity: 400 });
      [1, 2].forEach((group) => slots.push({ componentType: 'tutorial', groupNumber: `T${group}`, day: DAYS[day], startTime: PERIODS[group][0], endTime: PERIODS[group][1], location: `C7.${code}.T${group}`, capacity: TUTORIAL_CAPACITY }));
      day += 1;
    }
    if (entry.labHours > 0) {
      [1, 2].forEach((group) => slots.push({ componentType: 'lab', groupNumber: `Lab${group}`, day: DAYS[5], startTime: PERIODS[group - 1][0], endTime: PERIODS[group - 1][1], location: `C6.${code}.Lab${group}`, capacity: 60 }));
    }
    report.offerings.push(`${entry.code} (${major} ${semester}): ${slots.length} slots`);
    if (apply) {
      await offeringService.createCourseOffering({
        course: course._id, term: term._id, academicYear: term.academicYear, eligibleGroups: [`${major} ${semester}`], published: true, slots,
      });
    }
  }
}

// 3. Courses + slots for study group `group`: lecture group N, one shared tutorial group owned by
//    lecture N, and a free lab group; slots used by other templates of the term are avoided.
// Every tutorial number is tried; the plan that fits the most courses wins.
function planTemplate(offerings, group, usedSlotIds) {
  const tutorialCandidates = [...new Set(offerings.flatMap((offering) => groupNumbers(offering, 'tutorial')))];
  let best = null;
  for (const tutorial of tutorialCandidates.length ? tutorialCandidates : [null]) {
    const chosen = [];
    const courses = [];
    let usable = true;
    for (const offering of offerings) {
      const picked = [];
      if (groupNumbers(offering, 'lecture').length) {
        const lecture = sessionsOf(offering, 'lecture', group);
        if (!lecture.length) continue; // this course has no lecture group N: not part of group N
        picked.push(...lecture);
      }
      if (groupNumbers(offering, 'tutorial').length) {
        const owner = lectureGroupForTutorial(offering, tutorial);
        const sessions = sessionsOf(offering, 'tutorial', tutorial);
        if (!sessions.length || (owner !== null && owner !== group) || sessions.some((slot) => usedSlotIds.has(String(slot._id)))) {
          usable = false;
          break;
        }
        picked.push(...sessions);
      }
      if (groupNumbers(offering, 'lab').length) {
        const lab = groupNumbers(offering, 'lab')
          .map((number) => sessionsOf(offering, 'lab', number))
          .find((sessions) => !sessions.some((slot) => usedSlotIds.has(String(slot._id))) && !clashes(sessions, [...chosen, ...picked]));
        if (!lab) continue;
        picked.push(...lab);
      }
      if (clashes(picked, chosen)) continue;
      chosen.push(...picked);
      courses.push({ offering: String(offering._id), slots: picked.map((slot) => String(slot._id)) });
    }
    if (usable && courses.length > (best?.length ?? 0)) best = courses;
  }
  return best;
}

const codesOf = (courses, offerings) => courses
  .map((course) => offerings.find((offering) => String(offering._id) === String(course.offering))?.course.code || '?')
  .join(', ');

// Groups needed for `activeStudents` (a group keeps ~10 tutorial seats free), at most one per lecture group.
async function ensureTemplates(term, major, semester, offerings, coordinatorId, activeStudents) {
  const lectureGroups = Math.max(1, ...offerings.map((offering) => groupNumbers(offering, 'lecture').length));
  const wanted = Math.min(lectureGroups, Math.max(1, Math.ceil(activeStudents / (TUTORIAL_CAPACITY - 10))));
  const templates = [];
  for (let group = 1; group <= lectureGroups; group += 1) {
    const label = `${major} s${semester} g${group}`;
    const existing = await ScheduleTemplate.findOne({ term: term._id, major, semester, groupNumber: group });
    if (existing) {
      if (existing.published) {
        templates.push(existing);
        report.templates.push(`${label}: reused (published): ${codesOf(existing.courses, offerings)}`);
      } else {
        report.templates.push(`${label}: exists but unpublished, left alone`);
      }
      continue;
    }
    if (templates.length >= wanted) continue;
    const used = new Set((await ScheduleTemplate.find({ term: term._id }).lean())
      .flatMap((template) => template.courses.flatMap((course) => course.slots.map(String))));
    const courses = planTemplate(offerings, group, used);
    if (!courses) {
      report.templates.push(`${label}: no valid course/slot combination`);
      continue;
    }
    report.templates.push(`${label}: ${apply ? 'created and published' : 'to create'}: ${codesOf(courses, offerings)}`);
    if (!apply) {
      templates.push({ _id: null, groupNumber: group, planned: true });
      continue;
    }
    const created = await createTemplate({ term: String(term._id), major, semester, groupNumber: group, courses }, coordinatorId);
    templates.push(await updateTemplate(created._id, { published: true }));
  }
  return templates;
}

// 4. Assign students with the Req 30 mechanism. Students are dealt over the cohort's groups and
//    every group's queue runs in parallel: groups use different tutorial/lab slots, so their seat
//    checks do not race (only the 400-seat lectures are shared). A full group falls back to the next.
let progress = 0;
async function assignCohort(major, semester, students, templates) {
  const key = `${major} s${semester}`;
  report.assigned[key] = { needed: students.length, assigned: 0, inactive: 0, failed: 0 };
  const usable = templates.filter((template) => template._id || template.planned);
  const active = [];
  for (const profile of students) {
    if (profile.user.accountStatus === 'active') active.push(profile);
    else {
      report.assigned[key].inactive += 1;
      report.skipped.push(`${profile.studentId} (${key}): inactive account, Req 30 cannot assign it`);
    }
  }
  if (!apply || usable.length === 0) {
    report.assigned[key].assigned += usable.length ? active.length : 0;
    if (!usable.length) active.forEach((profile) => report.skipped.push(`${profile.studentId} (${key}): no published template`));
    report.assigned[key].failed += usable.length ? 0 : active.length;
    return;
  }
  const queues = usable.map(() => []);
  active.forEach((profile, index) => queues[index % usable.length].push(profile));
  await Promise.all(queues.map(async (queue, queueIndex) => {
    for (const profile of queue) {
      let done = false;
      let lastError = '';
      for (let attempt = 0; attempt < usable.length && !done; attempt += 1) {
        try {
          await assignStudent(usable[(queueIndex + attempt) % usable.length]._id, profile._id);
          done = true;
        } catch (error) {
          lastError = error.message;
        }
      }
      if (done) report.assigned[key].assigned += 1;
      else {
        report.assigned[key].failed += 1;
        report.skipped.push(`${profile.studentId} (${key}): ${lastError}`);
      }
      progress += 1;
      if (progress % 50 === 0) console.log(`  ${progress} students processed`);
    }
  }));
}

// 5. Advising students, one per visibility state (first clash-free group of each course).
async function seedAdvisingStates(term) {
  for (const { email, status, maxCourses } of ADVISING_STATES) {
    const user = await User.findOne({ email, role: 'advising-student' }).lean();
    const profile = user && await StudentProfile.findOne({ user: user._id }).lean();
    if (!profile) {
      report.skipped.push(`${email}: advising student not found`);
      continue;
    }
    if (profile.workflowStatus !== status) {
      report.skipped.push(`${email}: workflow status is ${profile.workflowStatus}, expected ${status}`);
      continue;
    }
    if (await StudentSchedule.exists({ studentProfile: profile._id, termId: term._id })) {
      report.advising.push(`${email}: already has a ${TERM.season} schedule, kept`);
      continue;
    }
    const semesters = [profile.currentSemester, profile.currentSemester - 1, profile.currentSemester - 2].filter((s) => s >= 1);
    const candidates = [];
    for (const semester of semesters) {
      for (const offering of await cohortOfferings(term, profile.major, semester)) {
        if (!candidates.some((other) => String(other._id) === String(offering._id))) candidates.push(offering);
      }
    }
    const chosen = [];
    const courses = [];
    for (const offering of candidates) {
      if (courses.length >= maxCourses) break;
      const picked = [];
      for (const type of ['lecture', 'tutorial', 'lab']) {
        const options = groupNumbers(offering, type).map((number) => sessionsOf(offering, type, number));
        if (!options.length) continue;
        const free = options.find((sessions) => !clashes(sessions, [...chosen, ...picked]));
        if (!free) { picked.length = 0; break; }
        picked.push(...free);
      }
      if (!picked.length) continue;
      chosen.push(...picked);
      courses.push({
        courseCode: offering.course.code,
        courseName: offering.course.name,
        creditHours: offering.course.creditHours ?? 0,
        slots: picked.map((slot) => ({ type: slot.componentType, groupNumber: slot.groupNumber, day: slot.day, startTime: slot.startTime, endTime: slot.endTime, room: slot.location })),
      });
    }
    report.advising.push(`${email}: ${status} schedule with ${courses.length} course(s)${apply ? '' : ' (dry run)'}`);
    if (apply && courses.length) {
      await StudentSchedule.create({
        student: user._id, studentProfile: profile._id, term: TERM, termId: term._id, groupNumber: 'Advising', status, courses,
      });
    }
  }
}

if (env.mongoDnsServers.length) dns.setServers(env.mongoDnsServers);
await mongoose.connect(env.mongoUri, { dbName: env.mongoDbName, serverSelectionTimeoutMS: 15000 });

try {
  console.log(`${apply ? 'Applying' : 'Dry run'} on database "${env.mongoDbName}", term ${TERM.season} ${TERM.academicYear}`);
  const term = await AcademicTerm.findOne(TERM);
  if (!term) throw new Error(`Term ${TERM.season} ${TERM.academicYear} not found; run the dev seed first.`);
  const coordinator = await User.findOne({ email: COORDINATOR_EMAIL }).lean();

  await raiseTutorialCapacity(term);

  // Normal students without a processed schedule, grouped by cohort.
  const normals = await User.find({ role: 'normal-student' }).select('_id accountStatus').lean();
  const scheduled = new Set((await StudentSchedule.find({ status: 'Processed' }).select('studentProfile').lean()).map((s) => String(s.studentProfile)));
  const profiles = (await StudentProfile.find({ user: { $in: normals.map((u) => u._id) } }).populate('user', 'accountStatus role').lean())
    .filter((profile) => !scheduled.has(String(profile._id)))
    .sort((a, b) => a.studentId.localeCompare(b.studentId));
  const cohorts = new Map();
  for (const profile of profiles) {
    const key = `${profile.major}|${profile.currentSemester}`;
    if (!cohorts.has(key)) cohorts.set(key, []);
    cohorts.get(key).push(profile);
  }
  console.log(`${profiles.length} normal student(s) without a processed schedule in ${cohorts.size} cohort(s)`);

  const jobs = [];
  for (const [key, students] of cohorts) {
    const [major, semesterText] = key.split('|');
    const semester = Number(semesterText);
    let offerings = await cohortOfferings(term, major, semester);
    if (!offerings.length) {
      await offerCohortCourses(term, major, semester);
      offerings = await cohortOfferings(term, major, semester);
    }
    if (!offerings.length && !apply && report.offerings.some((line) => line.includes(`(${major} ${semester})`))) {
      report.templates.push(`${major} s${semester} g1: to create once its new offerings exist (dry run)`);
      report.assigned[`${major} s${semester}`] = { needed: students.length, assigned: students.filter((s) => s.user.accountStatus === 'active').length, inactive: students.filter((s) => s.user.accountStatus !== 'active').length, failed: 0 };
      continue;
    }
    const active = students.filter((student) => student.user.accountStatus === 'active').length;
    const templates = await ensureTemplates(term, major, semester, offerings, coordinator?._id, active);
    jobs.push(() => assignCohort(major, semester, students, templates));
  }
  // Templates exist for every cohort; now all cohorts are assigned in parallel.
  await Promise.all(jobs.map((job) => job()));

  await seedAdvisingStates(term);

  console.log(`\n${report.capacity}`);
  console.log('\nNew offerings:'); (report.offerings.length ? report.offerings : ['(none)']).forEach((line) => console.log(`  ${line}`));
  console.log('\nTemplates:'); report.templates.forEach((line) => console.log(`  ${line}`));
  console.log('\nNormal students per cohort:'); console.table(report.assigned);
  console.log('Advising students:'); report.advising.forEach((line) => console.log(`  ${line}`));
  console.log(`\nSkipped (${report.skipped.length}):`); report.skipped.forEach((line) => console.log(`  ${line}`));
  if (!apply) console.log('\nDry run: nothing was written. Re-run with --apply.');
} finally {
  await mongoose.disconnect();
}
