import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import AcademicTerm from '../src/models/AcademicTerm.js';
import CourseOffering from '../src/models/CourseOffering.js';
import StudentProfile from '../src/models/StudentProfile.js';
import ScheduleTemplate from '../src/models/ScheduleTemplate.js';
import StandardScheduleGroup from '../src/models/StandardScheduleGroup.js';
import StudentSchedule from '../src/models/StudentSchedule.js';
import '../src/models/Course.js';

dotenv.config({ path: fileURLToPath(new URL('../.env', import.meta.url)) });

const DRY_RUN = process.argv.includes('--dry-run');
const TEACHING_DAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday'];
const report = { groups: [], normal: [], advising: [], skipped: [] };

const skip = (where, reason) => {
  report.skipped.push(`${where}: ${reason}`);
};
const overlaps = (a, b) => a.day === b.day && a.startTime < b.endTime && b.startTime < a.endTime;
const clashes = (slots, chosen) => slots.some((s) => chosen.some((c) => overlaps(s, c)));
const numberOf = (value) => {
  const match = String(value ?? '').match(/\d+/);
  return match ? Number(match[0]) : null;
};
const termSnapshot = (term) => ({ academicYear: term.academicYear, season: term.season });

async function loadOffering(id, term) {
  const offering = await CourseOffering.findById(id).populate('course', 'code name creditHours').lean();
  if (!offering || !offering.course) {
    skip(`offering ${id}`, 'not found');
    return null;
  }
  const code = offering.course.code;
  if (String(offering.term) !== String(term._id)) {
    skip(code, `not offered in ${term.season} ${term.academicYear}`);
    return null;
  }
  if (!offering.published) {
    skip(code, 'not published');
    return null;
  }
  const slots = offering.slots.filter((slot) => {
    if (TEACHING_DAYS.includes(slot.day)) return true;
    skip(code, `slot ${slot.groupNumber} has unsupported day "${slot.day}", ignored`);
    return false;
  });
  return { id: offering._id, code, course: offering.course, slots };
}

function toScheduledCourse(offering, slots) {
  return {
    courseCode: offering.course.code,
    courseName: offering.course.name,
    creditHours: offering.course.creditHours ?? 0,
    slots: slots.map((s) => ({
      type: s.componentType,
      groupNumber: s.groupNumber,
      day: s.day,
      startTime: s.startTime,
      endTime: s.endTime,
      room: s.location ?? '',
      instructor: '',
    })),
  };
}

// Study group n uses lecture L<n>, tutorial T<n>, and the lab whose number is n (when the course has labs).
function templateSlotsFor(offering, n) {
  const lecture = offering.slots.filter((s) => s.componentType === 'lecture' && s.groupNumber === `L${n}`);
  const tutorial = offering.slots.filter((s) => s.componentType === 'tutorial' && s.groupNumber === `T${n}`);
  const hasLabs = offering.slots.some((s) => s.componentType === 'lab');
  const lab = offering.slots.filter((s) => s.componentType === 'lab' && numberOf(s.groupNumber) === n);
  if (lecture.length === 0) return { error: `no lecture group L${n}` };
  if (tutorial.length === 0) return { error: `no tutorial group T${n}` };
  if (hasLabs && lab.length === 0) return { error: `no lab group for study group ${n}` };
  return { slots: [...lecture, ...tutorial, ...lab] };
}

const groupsOf = (slots, type) =>
  [...new Set(slots.filter((s) => s.componentType === type).map((s) => s.groupNumber))].map((g) =>
    slots.filter((s) => s.componentType === type && s.groupNumber === g),
  );

// Advising students: picks the first lecture/tutorial/lab combination that clashes with nothing already chosen.
function firstFreeChoice(slots, taken) {
  const types = ['lecture', 'tutorial', 'lab'].filter((t) => slots.some((s) => s.componentType === t));
  if (!types.includes('lecture') || !types.includes('tutorial')) return null;
  const options = types.map((t) => groupsOf(slots, t));
  const search = (i, picked) => {
    if (i === types.length) return picked;
    for (const group of options[i]) {
      if (clashes(group, picked)) continue;
      const found = search(i + 1, [...picked, ...group]);
      if (found) return found;
    }
    return null;
  };
  const found = search(0, [...taken]);
  return found ? found.slice(taken.length) : null;
}

async function setProfileStatus(profileId, workflowStatus) {
  await StudentProfile.updateOne(
    { _id: profileId },
    { $set: { workflowStatus, workflowUpdatedAt: new Date() }, $unset: { blockingStep: '' } },
  );
}

async function planStudyGroup(n, normal, term) {
  const courses = [];
  const scheduled = [];
  const taken = [];
  for (const entry of normal.courses) {
    const offering = await loadOffering(entry.offering, term);
    if (!offering) continue;
    const picked = templateSlotsFor(offering, n);
    if (picked.error) {
      skip(`group ${n} ${offering.code}`, picked.error);
      continue;
    }
    if (clashes(picked.slots, taken)) {
      skip(`group ${n} ${offering.code}`, 'clashes with another course in this group');
      continue;
    }
    taken.push(...picked.slots);
    courses.push({ offering: offering.id, slots: picked.slots.map((s) => s._id) });
    scheduled.push(toScheduledCourse(offering, picked.slots));
  }
  return { courses, scheduled };
}

async function writeStudyGroup(n, normal, term, plan) {
  if (DRY_RUN) {
    report.groups.push(`group ${n}: ${plan.courses.length} courses (dry run)`);
    return null;
  }
  const key = { term: term._id, major: normal.major, semester: normal.semester, groupNumber: n };
  await ScheduleTemplate.updateOne(
    key,
    { $set: { courses: plan.courses, published: true } },
    { upsert: true, runValidators: true, setDefaultsOnInsert: true },
  );
  await StandardScheduleGroup.updateOne(
    {
      'term.academicYear': term.academicYear,
      'term.season': term.season,
      major: normal.major,
      semester: normal.semester,
      groupNumber: String(n),
    },
    { $set: { published: true, courses: plan.scheduled } },
    { upsert: true, runValidators: true, setDefaultsOnInsert: true },
  );
  report.groups.push(`group ${n}: ${plan.courses.length} courses`);
  return ScheduleTemplate.findOne(key).lean();
}

async function assignNormal(studentId, n, normal, term, template, scheduled) {
  const where = `student ${studentId}`;
  const profile = await StudentProfile.findOne({ studentId }).lean();
  if (!profile) return skip(where, 'profile not found');
  if (profile.major !== normal.major || profile.currentSemester !== normal.semester) {
    return skip(where, `is ${profile.major} semester ${profile.currentSemester}, not ${normal.major} semester ${normal.semester}`);
  }
  if (DRY_RUN || !template) {
    report.normal.push(`${studentId} -> group ${n} (dry run)`);
    return;
  }
  await StudentSchedule.updateOne(
    { studentProfile: profile._id, termId: term._id },
    {
      $set: {
        student: profile.user,
        studentProfile: profile._id,
        term: termSnapshot(term),
        termId: term._id,
        template: template._id,
        groupNumber: String(n),
        status: 'Processed',
        courses: scheduled,
      },
    },
    { upsert: true, runValidators: true, setDefaultsOnInsert: true },
  );
  await setProfileStatus(profile._id, 'Schedule Assigned');
  report.normal.push(`${studentId} -> group ${n}`);
}

async function writeAdvising(entry, term) {
  const where = `advising student ${entry.studentId}`;
  if (!entry.courses || entry.courses.length === 0) return skip(where, 'no courses listed in the data file');
  const profile = await StudentProfile.findOne({ studentId: entry.studentId }).lean();
  if (!profile) return skip(where, 'profile not found');

  const taken = [];
  const scheduled = [];
  for (const offeringId of entry.courses) {
    const offering = await loadOffering(offeringId, term);
    if (!offering) continue;
    const picked = firstFreeChoice(offering.slots, taken);
    if (!picked) {
      skip(`${where} ${offering.code}`, 'no lecture/tutorial/lab combination without a clash');
      continue;
    }
    taken.push(...picked);
    scheduled.push(toScheduledCourse(offering, picked));
  }
  if (scheduled.length === 0) return skip(where, 'no course could be scheduled');

  if (DRY_RUN) {
    report.advising.push(`${entry.studentId}: ${scheduled.length} courses (dry run)`);
    return;
  }
  await StudentSchedule.updateOne(
    { studentProfile: profile._id, termId: term._id },
    {
      $set: {
        student: profile.user,
        studentProfile: profile._id,
        term: termSnapshot(term),
        termId: term._id,
        groupNumber: 'Custom',
        status: 'Processed',
        courses: scheduled,
      },
      $unset: { template: '' },
    },
    { upsert: true, runValidators: true, setDefaultsOnInsert: true },
  );
  await setProfileStatus(profile._id, 'Processed');
  report.advising.push(`${entry.studentId}: ${scheduled.length} courses`);
}

function printReport() {
  const section = (title, lines) => {
    console.log(`\n${title}`);
    if (lines.length === 0) console.log('  (none)');
    lines.forEach((line) => console.log(`  ${line}`));
  };
  console.log(DRY_RUN ? 'DRY RUN: nothing was written.' : 'WRITTEN to the database.');
  section('Study-group templates', report.groups);
  section('Normal students assigned', report.normal);
  section('Advising students scheduled', report.advising);
  section('Skipped (fix the data file or the course, then run again)', report.skipped);
}

async function main() {
  if (!process.env.MONGODB_URI) throw new Error('MONGODB_URI is not set in server/.env');
  const data = JSON.parse(
    fs.readFileSync(new URL('./seed-data/spring-2026-2027.json', import.meta.url), 'utf8'),
  );

  await mongoose.connect(process.env.MONGODB_URI, { dbName: 'test' });
  const term = await AcademicTerm.findOne(data.term).lean();
  if (!term) throw new Error(`Term ${data.term.season} ${data.term.academicYear} not found`);

  for (const group of data.normal.groups) {
    const plan = await planStudyGroup(group.groupNumber, data.normal, term);
    if (plan.courses.length === 0) {
      skip(`group ${group.groupNumber}`, 'no courses could be added, no template written');
      continue;
    }
    const template = await writeStudyGroup(group.groupNumber, data.normal, term, plan);
    for (const studentId of group.students) {
      await assignNormal(studentId, group.groupNumber, data.normal, term, template, plan.scheduled);
    }
  }

  for (const entry of data.advisingStudents) {
    await writeAdvising(entry, term);
  }

  printReport();
}

main()
  .catch((error) => {
    console.error('Seed failed:', error.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());