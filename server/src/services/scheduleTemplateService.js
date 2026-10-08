import mongoose from 'mongoose';
import AcademicTerm from '../models/AcademicTerm.js';
import CourseOffering from '../models/CourseOffering.js';
import ScheduleTemplate from '../models/ScheduleTemplate.js';
import { AppError } from '../utils/AppError.js';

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
  if (data.courses !== undefined) {
    await validateTemplateCourses(template.term, data.courses);
    template.courses = data.courses;
  }
  if (data.published === true && data.courses === undefined) {
    await validateTemplateCourses(template.term, template.courses);
  }
  for (const field of EDITABLE_FIELDS) {
    if (data[field] !== undefined) template[field] = data[field];
  }
  return saveTemplate(template);
}   