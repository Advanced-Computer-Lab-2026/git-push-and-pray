import mongoose from 'mongoose';
import AcademicTerm from '../models/AcademicTerm.js';
import CourseOffering from '../models/CourseOffering.js';
import ScheduleTemplate from '../models/ScheduleTemplate.js';
import { AppError } from '../utils/AppError.js';
import { ROLES } from '../constants/roles.js';
import Schedule from '../models/Schedule.js';
import StandardScheduleGroup from '../models/StandardScheduleGroup.js';
import StudentProfile from '../models/StudentProfile.js';
import StudentSchedule from '../models/StudentSchedule.js';
import { recordWorkflowAction } from './workflowStatusService.js';

export const slotsOverlap = (a, b) => a.day === b.day && a.startTime < b.endTime && b.startTime < a.endTime;

// Group numbers can be written "1", "L1", "T1", "Lab1", "G1"... we only compare the number part.
export const groupNumberOf = (value) => {
  const match = String(value ?? '').match(/\d+/);
  return match ? Number(match[0]) : null;
};

function assertValidGroupNumber(groupNumber) {
  const number = Number(groupNumber);
  if (!Number.isInteger(number) || number < 1) throw new AppError('Group number must be a positive whole number.', 400);
  return number;
}

// COHORT RULE: a normal student's standard template only contains courses of its major and semester.
// A course fits when its recommended semester and major match, or when the offering explicitly lists
// the cohort in its eligible groups (e.g. "DMET 7" for the shared course CSEN 701). Electives have no semester.
const cohortLabel = (major, semester) => `${major} ${semester}`.toLowerCase().replace(/\s+/g, ' ');

export function courseFitsCohort(offering, major, semester) {
  const label = cohortLabel(major, semester);
  if ((offering.eligibleGroups || []).some((group) => cohortLabel(...String(group).trim().split(/\s+/)) === label)) return true;
  const course = offering.course || {};
  if ((course.additionalCohorts || []).some((cohort) => cohortLabel(cohort.major, cohort.semester) === label)) return true;
  const semesterFits = course.recommendedSemester == null
    ? course.courseType === 'elective'
    : Number(course.recommendedSemester) === Number(semester);
  const majorFits = !course.major || ['all', 'met'].includes(String(course.major).toLowerCase()) || course.major === major;
  return semesterFits && majorFits;
}

// TUTORIAL RULE: tutorial groups are split over the lecture groups in ascending order
// (e.g. 3 lectures and 30 tutorials: T1-T10 -> L1, T11-T20 -> L2, T21-T30 -> L3).
// Returns the lecture group a tutorial belongs to, or null when the offering has no such split.
export function lectureGroupForTutorial(offering, tutorialNumber) {
  const numbersOf = (type) => [...new Set(offering.slots
    .filter((slot) => slot.componentType === type)
    .map((slot) => groupNumberOf(slot.groupNumber))
    .filter((number) => number !== null))].sort((a, b) => a - b);
  const lectures = numbersOf('lecture');
  const tutorials = numbersOf('tutorial');
  if (lectures.length < 2 || tutorials.length < lectures.length) return null;
  const index = tutorials.indexOf(Number(tutorialNumber));
  if (index < 0) return null;
  const perLecture = Math.ceil(tutorials.length / lectures.length);
  return lectures[Math.min(Math.floor(index / perLecture), lectures.length - 1)];
}

export async function validateTemplateCourses(termId, courses, templateGroupNumber, cohort = null) {
  if (!Array.isArray(courses) || courses.length === 0) throw new AppError('A template must contain at least one course.', 400);

  const chosenSlots = [];
  const seenOfferings = new Set();
  const tutorialGroupsUsed = new Map();

  for (const entry of courses) {
    if (!mongoose.isValidObjectId(entry.offering)) throw new AppError('Invalid course offering id.', 400);
    if (seenOfferings.has(String(entry.offering))) throw new AppError('The same course was added twice.', 400);
    seenOfferings.add(String(entry.offering));
// .populate('course', 'code name') replaces the course ID with the real code and name
    const offering = await CourseOffering.findById(entry.offering).populate('course', 'code name major recommendedSemester courseType additionalCohorts');
    if (!offering) throw new AppError('Course offering not found.', 404);
    const code = offering.course.code;
    if (String(offering.term) !== String(termId)) throw new AppError(`${code} is not offered in the selected term.`, 400);
    if (!offering.published) throw new AppError(`${code} is not published for this term.`, 400);
    if (cohort && !courseFitsCohort(offering, cohort.major, cohort.semester)) {
      throw new AppError(`${code} is not a ${cohort.major} semester ${cohort.semester} course.`, 400);
    }

    const slots = (entry.slots || []).map((slotId) => offering.slots.id(slotId));
    if (slots.length === 0 || slots.some((slot) => !slot)) throw new AppError(`Select valid slots for ${code}.`, 400);

    const requiredTypes = new Set(offering.slots.map((slot) => slot.componentType));
    const chosenTypes = new Set(slots.map((slot) => slot.componentType));
    for (const type of requiredTypes) {
      if (!chosenTypes.has(type)) throw new AppError(`${code} is missing a ${type} slot.`, 400);
    }
    for (const type of chosenTypes) {
      const chosenOfType = slots.filter((slot) => slot.componentType === type);
      const groupNumbers = new Set(chosenOfType.map((slot) => slot.groupNumber));
      if (groupNumbers.size > 1) throw new AppError(`${code}: choose only one ${type} group.`, 400);
      const [groupNumber] = groupNumbers;
      const fullGroup = offering.slots.filter((slot) => slot.componentType === type && slot.groupNumber === groupNumber);
      if (groupNumber !== undefined && fullGroup.length !== chosenOfType.length) {
        throw new AppError(`${code}: ${type} group ${groupNumber} meets ${fullGroup.length} times a week, select all of its sessions.`, 400);
      }
      // GROUP RULES: study group N always uses lecture group N, and one tutorial group is shared by every course.
      if (type === 'lecture' && groupNumberOf(groupNumber) !== Number(templateGroupNumber)) {
        throw new AppError(`${code}: group ${templateGroupNumber} must use lecture group ${templateGroupNumber}.`, 400);
      }
      if (type === 'tutorial') {
        tutorialGroupsUsed.set(code, groupNumberOf(groupNumber));
        const owner = lectureGroupForTutorial(offering, groupNumberOf(groupNumber));
        if (owner !== null && owner !== Number(templateGroupNumber)) {
          throw new AppError(`${code}: tutorial group ${groupNumber} belongs to lecture group ${owner}, not group ${templateGroupNumber}.`, 400);
        }
      }
    }

    for (const slot of slots) {
      const clash = chosenSlots.find((other) => slotsOverlap(slot, other));
      if (clash) throw new AppError(`${code} ${slot.componentType} clashes with ${clash.code} ${clash.componentType} on ${slot.day}.`, 409);
      chosenSlots.push({ code, componentType: slot.componentType, day: slot.day, startTime: slot.startTime, endTime: slot.endTime });
    }
  }

  const tutorialNumbers = new Set(tutorialGroupsUsed.values());
  if (tutorialNumbers.size > 1) {
    const used = [...tutorialGroupsUsed.entries()].map(([code, number]) => `${code}: T${number}`).join(', ');
    throw new AppError(`All courses must use the same tutorial group (${used}).`, 400);
  }
}
async function findTemplateOrFail(id) {
  if (!mongoose.isValidObjectId(id)) throw new AppError('Schedule template not found.', 404);
  const template = await ScheduleTemplate.findById(id);
  if (!template) throw new AppError('Schedule template not found.', 404);
  return template;
}

// A helper function to save a template and handle errors in one place, so that both create and update can use it. 
async function saveTemplate(template) {
  const duplicate = await ScheduleTemplate.exists({
    _id: { $ne: template._id },
    term: template.term,
    major: template.major,
    semester: template.semester,
    groupNumber: template.groupNumber,
  });
  if (duplicate) throw new AppError('A template for this term, major, semester and group already exists.', 409);
  try {
    return await template.save();
  } catch (error) {
    if (error.code === 11000) throw new AppError('A template for this term, major, semester and group already exists.', 409);
    if (error.name === 'ValidationError') throw new AppError(error.message, 400);
    throw error;
  }
}
// A helper function that converts the template into usable schedule entries 
const toScheduleEntries = (courses) => courses.map((course) => ({ courseOffering: course.offering, assignedSlots: course.slots }));
// Checking if there are enough seats in the selected slot(s), excludeScheduleIds makes sure if Student group changed but it has the same lecture slot not to count him twice
//ex: Math 101 grp7 &8 are in the same lecuture slot if the student was in 7 and now he is in 8 he is only counted once 
async function checkSeats(courses, seatsNeeded, excludeScheduleIds = []) {
  for (const course of courses) {
    const offering = await CourseOffering.findById(course.offering).populate('course', 'code');
    if (!offering) throw new AppError('Course offering not found.', 404);
    for (const slotId of course.slots) {
      const slot = offering.slots.id(slotId);
      if (!slot || slot.capacity == null) continue;
      const taken = await Schedule.countDocuments({ 'entries.assignedSlots': slotId, _id: { $nin: excludeScheduleIds } });
      if (taken + seatsNeeded > slot.capacity) {
        throw new AppError(`${offering.course.code} ${slot.componentType} (${slot.day} ${slot.startTime}–${slot.endTime}) is full: ${slot.capacity - taken} seat(s) left, ${seatsNeeded} needed.`, 409);
      }
    }
  }
}

const slotIdsOf = (courses) => courses.flatMap((course) => course.slots || course.assignedSlots || []);

async function syncAssignedCounts(slotIds) {
  for (const slotId of new Set(slotIds.map(String))) {
    const count = await Schedule.countDocuments({ 'entries.assignedSlots': slotId });
    await CourseOffering.updateOne({ 'slots._id': slotId }, { $set: { 'slots.$.assignedStudentsCount': count } });
  }
}

// STUDENT-FACING COPIES:
// The student's "My Schedule" / "My Courses" / swap pages (Reqs 33, 34, 49) read StudentSchedule and
// StandardScheduleGroup, which store readable course names, times and rooms instead of slot IDs.
// These helpers build those copies from a template so everything the student sees matches it.
async function termSnapshotOf(termId) {
  const term = await AcademicTerm.findById(termId);
  return term ? { academicYear: term.academicYear, season: term.season } : null;
}

async function scheduledCoursesFor(courses) {
  const result = [];
  for (const course of courses) {
    const offering = await CourseOffering.findById(course.offering)
      .populate('course', 'code name creditHours')
      .populate('instructors', 'fullName');
    if (!offering) continue;
    const chosen = new Set((course.slots || []).map(String));
    const instructor = (offering.instructors || []).map((user) => user.fullName).filter(Boolean).join(', ');
    result.push({
      courseCode: offering.course.code,
      courseName: offering.course.name,
      creditHours: offering.course.creditHours ?? 0,
      slots: offering.slots
        .filter((slot) => chosen.has(String(slot._id)))
        .map((slot) => ({
          type: slot.componentType,
          groupNumber: slot.groupNumber,
          day: slot.day,
          startTime: slot.startTime,
          endTime: slot.endTime,
          room: slot.location,
          instructor,
        })),
    });
  }
  return result;
}

const standardGroupKey = (termSnapshot, template) => ({
  'term.academicYear': termSnapshot.academicYear,
  'term.season': termSnapshot.season,
  major: template.major,
  semester: template.semester,
  groupNumber: String(template.groupNumber),
});

// Keeps the swap feature's copy of this group (Req 34) identical to the template.
async function syncStandardGroup(template, previousKey = null) {
  const termSnapshot = await termSnapshotOf(template.term);
  if (!termSnapshot) return;
  const key = standardGroupKey(termSnapshot, template);
  if (previousKey && JSON.stringify(previousKey) !== JSON.stringify(key)) await StandardScheduleGroup.deleteOne(previousKey);
  await StandardScheduleGroup.findOneAndUpdate(
    key,
    {
      term: termSnapshot,
      major: template.major,
      semester: template.semester,
      groupNumber: String(template.groupNumber),
      published: template.published,
      courses: await scheduledCoursesFor(template.courses),
    },
    { upsert: true, runValidators: true, setDefaultsOnInsert: true },
  );
}

// Creates or replaces the student's processed schedule, and marks the student "Schedule Assigned" (Req 6 list).
async function writeStudentSchedule(profile, template) {
  await StudentSchedule.findOneAndUpdate(
    { studentProfile: profile._id, termId: template.term },
    {
      student: profile.user._id ?? profile.user,
      studentProfile: profile._id,
      term: await termSnapshotOf(template.term),
      termId: template.term,
      template: template._id,
      groupNumber: String(template.groupNumber),
      status: 'Processed',
      courses: await scheduledCoursesFor(template.courses),
    },
    { upsert: true, runValidators: true, setDefaultsOnInsert: true },
  );
  // Req 6: the status is calculated from this completed action, not written directly.
  await recordWorkflowAction(profile._id, 'schedule_assigned', { term: template.term });
}

// After a template edit, every assigned student's processed schedule gets the new courses/times.
async function refreshStudentSchedules(template) {
  if (!(await StudentSchedule.exists({ template: template._id }))) return;
  await StudentSchedule.updateMany(
    { template: template._id },
    { courses: await scheduledCoursesFor(template.courses), groupNumber: String(template.groupNumber) },
  );
}

export async function createTemplate(data, userId) {
  if (!mongoose.isValidObjectId(data.term) || !(await AcademicTerm.exists({ _id: data.term }))) throw new AppError('Academic term not found.', 404);
  const groupNumber = assertValidGroupNumber(data.groupNumber);
  await validateTemplateCourses(data.term, data.courses, groupNumber, { major: data.major, semester: Number(data.semester) });
  // Same as before, but the try/catch now lives in saveTemplate (so update can reuse it).
  const saved = await saveTemplate(new ScheduleTemplate({ term: data.term, major: data.major, semester: data.semester, groupNumber, courses: data.courses, createdBy: userId }));
  await syncStandardGroup(saved);
  return saved;
}

export async function getTemplateOptions(termId, { major, semester } = {}) {
  const terms = await AcademicTerm.find().sort({ createdAt: -1 });
  let offerings = termId && mongoose.isValidObjectId(termId)
    ? await CourseOffering.find({ term: termId, published: true }).populate('course', 'code name creditHours major recommendedSemester courseType additionalCohorts')
    : [];
  // Only show the courses of the chosen major and semester, so the list changes when the semester changes.
  if (major && semester) offerings = offerings.filter((offering) => courseFitsCohort(offering, major, Number(semester)));
  return { terms, offerings };
}
export async function listTemplates({ term, major, semester } = {}) {
  const filter = {};
  if (term && mongoose.isValidObjectId(term)) filter.term = term;
  if (major) filter.major = major;
  if (semester) filter.semester = Number(semester);
  return ScheduleTemplate.find(filter)
    .populate('term', 'season academicYear')
    .sort({ semester: 1, groupNumber: 1 });
}

export async function getTemplate(id) {
  const template = await findTemplateOrFail(id);
  return template.populate([
    { path: 'term' },
    { path: 'courses.offering', populate: { path: 'course', select: 'code name creditHours' } },
  ]);
}

const EDITABLE_FIELDS = ['major', 'semester', 'groupNumber', 'published'];

export async function updateTemplate(id, data) {
  const template = await findTemplateOrFail(id);

  // If there are students assigned to this template, we need to check that the changes are allowed.    
  const assignedSchedules = await Schedule.find({ template: template._id });
  const hasStudents = assignedSchedules.length > 0;
  const previousSlotIds = slotIdsOf(template.courses);
  const termSnapshot = await termSnapshotOf(template.term);
  const previousStandardKey = termSnapshot ? standardGroupKey(termSnapshot, template) : null;
  const groupNumber = data.groupNumber !== undefined ? assertValidGroupNumber(data.groupNumber) : template.groupNumber;
  const groupChanged = groupNumber !== template.groupNumber;
  const cohort = {
    major: data.major !== undefined ? data.major : template.major,
    semester: data.semester !== undefined ? Number(data.semester) : template.semester,
  };
  const cohortChanged = cohort.major !== template.major || cohort.semester !== template.semester;

  if (hasStudents) {
    // Changing major/semester would make the assigned students no longer match this group.
    if ((data.major !== undefined && data.major !== template.major) || (data.semester !== undefined && Number(data.semester) !== template.semester)) {
      throw new AppError('Major and semester cannot change while students are assigned to this group.', 409);
    }
    // req 30 says that the proccessed schedule must be created from a published template.So before unpublishing a template, we must make sure that no students are assigned to it.
    if (data.published === false) {
      throw new AppError('Move the assigned students to another group before unpublishing this template.', 409);
    }
  }

  if (data.courses !== undefined) {
    await validateTemplateCourses(template.term, data.courses, groupNumber, cohort);
    // Every assigned student needs a seat in every new slot. Their current schedules are
    // excluded from the count because they are about to be replaced.
    if (hasStudents) await checkSeats(data.courses, assignedSchedules.length, assignedSchedules.map((schedule) => schedule._id));
    template.courses = data.courses;
  } else if (groupChanged || cohortChanged || data.published === true) {
    // A new group number means new lecture groups, a new major/semester means different courses,
    // and publishing re-checks that every offering is still published.
    await validateTemplateCourses(template.term, template.courses, groupNumber, cohort);
  }
  for (const field of EDITABLE_FIELDS) {
    if (data[field] !== undefined) template[field] = data[field];
  }
  template.groupNumber = groupNumber;

  const saved = await saveTemplate(template);

  // REFRESH STUDENT SCHEDULES:
  // The template changed, so copy its new courses/slots into every assigned student's schedule.
  // This is what makes "edit the template → students' schedules update automatically" work.
  if (hasStudents && (data.courses !== undefined || groupChanged)) {
    await Schedule.updateMany({ template: template._id }, { entries: toScheduleEntries(saved.courses) });
    await syncAssignedCounts([...previousSlotIds, ...slotIdsOf(saved.courses)]);
  }
  if (hasStudents) await refreshStudentSchedules(saved);
  await syncStandardGroup(saved, previousStandardKey);

  return saved;
}
// a helper function to list all students eligible for a template
export async function listEligibleStudents(templateId) {
  const template = await findTemplateOrFail(templateId);
  const profiles = await StudentProfile.find({ major: template.major, currentSemester: template.semester }).populate('user', 'fullName email role accountStatus');
  const normalStudents = profiles.filter((profile) => profile.user && profile.user.role === ROLES.NORMAL_STUDENT);
  const schedules = await Schedule.find({ student: { $in: normalStudents.map((profile) => profile._id) }, term: template.term }).populate('template', 'groupNumber');

  return normalStudents.map((profile) => {
    const schedule = schedules.find((item) => String(item.student) === String(profile._id));
    return {
      _id: profile._id,
      studentId: profile.studentId,
      fullName: profile.user.fullName,
      email: profile.user.email,
      accountStatus: profile.user.accountStatus,
      currentGroup: schedule?.template ? { _id: schedule.template._id, groupNumber: schedule.template.groupNumber } : null,
    };
  });
}

export async function assignStudent(templateId, studentProfileId) {
  const template = await findTemplateOrFail(templateId);
  if (!template.published) throw new AppError('Only published templates can be assigned to students.', 400);

  if (!mongoose.isValidObjectId(studentProfileId)) throw new AppError('Student not found.', 404);
  const profile = await StudentProfile.findById(studentProfileId).populate('user', 'role accountStatus');
  if (!profile || !profile.user) throw new AppError('Student not found.', 404);
  //making sure he/she is a normal student 
  if (profile.user.role !== ROLES.NORMAL_STUDENT) throw new AppError('Only normal students can be assigned to a standard schedule group.', 400);
  if (profile.user.accountStatus !== 'active') throw new AppError('This student account is inactive.', 400);

  // TO DISCUSS WITH TA: Req 30 does not explicitly say the student must match the template's major and semester.
  // We enforce it because Req 28 creates templates "by major, semester and study group",
  // so a CS semester 5 group is meant for CS semester 5 students only.
  if (profile.major !== template.major || profile.currentSemester !== template.semester) {
    throw new AppError(`This group is for ${template.major} semester ${template.semester} students only.`, 400);
  }

  const existing = await Schedule.findOne({ student: profile._id, term: template.term });
  if (existing && String(existing.template) === String(template._id)) throw new AppError('The student is already in this group.', 409);

  await checkSeats(template.courses, 1, existing ? [existing._id] : []);

  const entries = toScheduleEntries(template.courses);
  const previousSlotIds = existing ? slotIdsOf(existing.entries) : [];
  let schedule;
  if (existing) {
    existing.template = template._id;
    existing.entries = entries;
    existing.status = 'processed';
    schedule = await existing.save();
  } else {
    schedule = await Schedule.create({ student: profile._id, term: template.term, template: template._id, status: 'processed', entries });
  }
  await syncAssignedCounts([...previousSlotIds, ...slotIdsOf(template.courses)]);
  // Creates the schedule the student actually sees in the Schedules tab / My Schedule page.
  await writeStudentSchedule(profile, template);
  return schedule;
}