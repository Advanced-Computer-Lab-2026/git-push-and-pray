import mongoose from 'mongoose';
import AcademicTerm from '../models/AcademicTerm.js';
import CourseOffering from '../models/CourseOffering.js';
import ScheduleTemplate from '../models/ScheduleTemplate.js';
import { AppError } from '../utils/AppError.js';
import { ROLES } from '../constants/roles.js';
import Schedule from '../models/Schedule.js';
import StudentProfile from '../models/StudentProfile.js';

export const slotsOverlap = (a, b) => a.day === b.day && a.startTime < b.endTime && b.startTime < a.endTime;

export async function validateTemplateCourses(termId, courses) {
  if (!Array.isArray(courses) || courses.length === 0) throw new AppError('A template must contain at least one course.', 400);
  
  const chosenSlots = [];
  const seenOfferings = new Set();

  for (const entry of courses) {
    if (!mongoose.isValidObjectId(entry.offering)) throw new AppError('Invalid course offering id.', 400);
    if (seenOfferings.has(String(entry.offering))) throw new AppError('The same course was added twice.', 400);
    seenOfferings.add(String(entry.offering));
// .populate('course', 'code name') replaces the course ID with the real code and name
    const offering = await CourseOffering.findById(entry.offering).populate('course', 'code name');
    if (!offering) throw new AppError('Course offering not found.', 404);
    const code = offering.course.code;
    if (String(offering.term) !== String(termId)) throw new AppError(`${code} is not offered in the selected term.`, 400);
    if (!offering.published) throw new AppError(`${code} is not published for this term.`, 400);

    const slots = (entry.slots || []).map((slotId) => offering.slots.id(slotId));
    if (slots.length === 0 || slots.some((slot) => !slot)) throw new AppError(`Select valid slots for ${code}.`, 400);

    const requiredTypes = new Set(offering.slots.map((slot) => slot.componentType));
    const chosenTypes = new Set(slots.map((slot) => slot.componentType));
    for (const type of requiredTypes) {
      if (!chosenTypes.has(type)) throw new AppError(`${code} is missing a ${type} slot.`, 400);
    }

    for (const slot of slots) {
      const clash = chosenSlots.find((other) => slotsOverlap(slot, other));
      if (clash) throw new AppError(`${code} ${slot.componentType} clashes with ${clash.code} ${clash.componentType} on ${slot.day}.`, 409);
      chosenSlots.push({ code, componentType: slot.componentType, day: slot.day, startTime: slot.startTime, endTime: slot.endTime });
    }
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

export async function createTemplate(data, userId) {
  if (!mongoose.isValidObjectId(data.term) || !(await AcademicTerm.exists({ _id: data.term }))) throw new AppError('Academic term not found.', 404);
  await validateTemplateCourses(data.term, data.courses);
  // Same as before, but the try/catch now lives in saveTemplate (so update can reuse it).
  return saveTemplate(new ScheduleTemplate({ term: data.term, major: data.major, semester: data.semester, groupNumber: data.groupNumber, courses: data.courses, createdBy: userId }));
}

export async function getTemplateOptions(termId) {
  const terms = await AcademicTerm.find().sort({ createdAt: -1 });
  const offerings = termId && mongoose.isValidObjectId(termId)
    ? await CourseOffering.find({ term: termId, published: true }).populate('course', 'code name creditHours')
    : [];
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
    await validateTemplateCourses(template.term, data.courses);
    // Every assigned student needs a seat in every new slot. Their current schedules are
    // excluded from the count because they are about to be replaced.
    if (hasStudents) await checkSeats(data.courses, assignedSchedules.length, assignedSchedules.map((schedule) => schedule._id));
    template.courses = data.courses;
  }
  if (data.published === true && data.courses === undefined) {
    await validateTemplateCourses(template.term, template.courses);
  }
  for (const field of EDITABLE_FIELDS) {
    if (data[field] !== undefined) template[field] = data[field];
  }

  const saved = await saveTemplate(template);

  // REFRESH STUDENT SCHEDULES:
  // The template changed, so copy its new courses/slots into every assigned student's schedule.
  // This is what makes "edit the template → students' schedules update automatically" work.
  if (hasStudents && data.courses !== undefined) {
    await Schedule.updateMany({ template: template._id }, { entries: toScheduleEntries(saved.courses) });
  }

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
  if (existing) {
    existing.template = template._id;
    existing.entries = entries;
    existing.status = 'processed';
    return existing.save();
  }
  return Schedule.create({ student: profile._id, term: template.term, template: template._id, status: 'processed', entries });
}