import mongoose from 'mongoose';
import { AppError } from '../utils/AppError.js';

const DAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
const SLOT_TYPES = ['lecture', 'tutorial', 'lab'];
const TIME_PATTERN = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

export function validateCreateOffering(req, res, next) {
  const {
    course,
    term,
    instructors = [],
    eligibleGroups = [],
    published = false,
    slots,
  } = req.body;

  if (!mongoose.Types.ObjectId.isValid(course)) {
    return next(new AppError('A valid course ID is required.', 400));
  }
  if (!mongoose.Types.ObjectId.isValid(term)) {
    return next(new AppError('A valid academic term ID is required.', 400));
  }
  if (!Array.isArray(instructors) || instructors.some((id) => !mongoose.Types.ObjectId.isValid(id))) {
    return next(new AppError('Instructors must be an array of valid user IDs.', 400));
  }
  if (!Array.isArray(eligibleGroups) || eligibleGroups.some((group) => typeof group !== 'string')) {
    return next(new AppError('Eligible groups must be an array of strings.', 400));
  }
  if (typeof published !== 'boolean') {
    return next(new AppError('Published must be a boolean value.', 400));
  }
  if (!Array.isArray(slots) || slots.length === 0) {
    return next(new AppError('Add at least one lecture, tutorial, or lab group.', 400));
  }

  for (const [index, slot] of slots.entries()) {
    if (!slot || typeof slot !== 'object' || Array.isArray(slot)) {
      return next(new AppError(`Group ${index + 1}: provide valid group details.`, 400));
    }

    const type = String(slot.componentType || '').toLowerCase().trim();
    const day = DAYS.find((candidate) => candidate.toLowerCase() === String(slot.day || '').toLowerCase().trim());
    const capacity = Number(slot.capacity);
    const startMinutes = timeToMinutes(slot.startTime);
    const endMinutes = timeToMinutes(slot.endTime);

    if (!SLOT_TYPES.includes(type)) {
      return next(new AppError(`Group ${index + 1}: choose lecture, tutorial, or lab.`, 400));
    }
    if (!String(slot.groupNumber || '').trim()) {
      return next(new AppError(`Group ${index + 1}: group number is required.`, 400));
    }
    if (!day) {
      return next(new AppError(`Group ${index + 1}: select a valid day.`, 400));
    }
    if (startMinutes === null || endMinutes === null || endMinutes <= startMinutes) {
      return next(new AppError(`Group ${index + 1}: enter a valid start and end time.`, 400));
    }
    if (!String(slot.location || '').trim()) {
      return next(new AppError(`Group ${index + 1}: room is required.`, 400));
    }
    if (!Number.isInteger(capacity) || capacity < 1) {
      return next(new AppError(`Group ${index + 1}: capacity must be a positive whole number.`, 400));
    }

    slot.componentType = type;
    slot.day = day;
    slot.groupNumber = String(slot.groupNumber).trim();
    slot.startTime = slot.startTime.trim();
    slot.endTime = slot.endTime.trim();
    slot.location = slot.location.trim();
    slot.capacity = capacity;
  }

  req.body.eligibleGroups = eligibleGroups.map((group) => group.trim()).filter(Boolean);
  return next();
}

export function validateOfferingPublication(req, res, next) {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
    return next(new AppError('Invalid Course Offering ID format.', 400));
  }
  if (typeof req.body.published !== 'boolean') {
    return next(new AppError('Published must be a boolean value.', 400));
  }

  return next();
}

function timeToMinutes(time) {
  if (typeof time !== 'string' || !TIME_PATTERN.test(time)) return null;
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
}
