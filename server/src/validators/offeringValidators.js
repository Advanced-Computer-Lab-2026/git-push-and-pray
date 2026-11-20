import mongoose from 'mongoose';
import { AppError } from '../utils/AppError.js';

const VALID_DAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
const VALID_SLOT_TYPES = ['lecture', 'tutorial', 'lab'];
const TIME_PATTERN = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

export const validateCreateOffering = (req, res, next) => {
  const { course, term } = req.body;
  const instructors = req.body.instructors ?? [];
  const eligibleGroups = req.body.eligibleGroups ?? [];
  const published = req.body.published ?? false;
  const { slots } = req.body;

  if (!mongoose.Types.ObjectId.isValid(course)) {
    return next(new AppError('A valid course ID is required.', 400));
  }
  if (!mongoose.Types.ObjectId.isValid(term)) {
    return next(new AppError('A valid academic term ID is required.', 400));
  }
  if (!Array.isArray(instructors) || instructors.some((id) => !mongoose.Types.ObjectId.isValid(id))) {
    return next(new AppError('Instructors must be an array of valid user IDs.', 400));
  }
  if (
    !Array.isArray(eligibleGroups) ||
    eligibleGroups.some((group) => typeof group !== 'string')
  ) {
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

    const type = String(slot.componentType || slot.type || '').toLowerCase().trim();
    const day = VALID_DAYS.find(
      (candidate) => candidate.toLowerCase() === String(slot.day || '').toLowerCase().trim(),
    );
    const startTime = typeof slot.startTime === 'string' ? slot.startTime.trim() : '';
    const endTime = typeof slot.endTime === 'string' ? slot.endTime.trim() : '';
    const location = String(slot.location || slot.room || '').trim();
    const capacity = Number(slot.capacity ?? slot.maxCapacity);
    const startMinutes = timeToMinutes(startTime);
    const endMinutes = timeToMinutes(endTime);

    if (!VALID_SLOT_TYPES.includes(type)) {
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
    if (!location) {
      return next(new AppError(`Group ${index + 1}: room is required.`, 400));
    }
    if (!Number.isInteger(capacity) || capacity < 1) {
      return next(new AppError(`Group ${index + 1}: capacity must be a positive whole number.`, 400));
    }
    if (
      slot.assignedStudentsCount !== undefined &&
      (!Number.isInteger(Number(slot.assignedStudentsCount)) ||
        Number(slot.assignedStudentsCount) < 0)
    ) {
      return next(new AppError(`Group ${index + 1}: assigned student count cannot be negative.`, 400));
    }

    slot.componentType = type;
    slot.day = day;
    slot.groupNumber = String(slot.groupNumber).trim();
    slot.startTime = startTime;
    slot.endTime = endTime;
    slot.location = location;
    slot.capacity = capacity;
  }

  req.body.instructors = instructors;
  req.body.eligibleGroups = eligibleGroups.map((group) => group.trim()).filter(Boolean);
  req.body.published = published;
  return next();
};

export const validateDuplicateOfferings = (req, res, next) => {
  const { sourceTermId, targetTermId } = req.body || {};
  if (!mongoose.Types.ObjectId.isValid(sourceTermId)) {
    return next(new AppError('A valid source academic term ID is required.', 400));
  }
  if (!mongoose.Types.ObjectId.isValid(targetTermId)) {
    return next(new AppError('A valid target academic term ID is required.', 400));
  }

  return next();
};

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

const OFFERING_FIELDS = new Set([
  'course',
  'term',
  'academicYear',
  'instructors',
  'eligibleGroups',
  'published',
]);
const SLOT_FIELDS = new Set([
  'componentType',
  'type',
  'groupNumber',
  'day',
  'startTime',
  'endTime',
  'location',
  'room',
  'capacity',
  'maxCapacity',
]);

function validateUpdateBody(body, allowedFields, resourceName) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return new AppError(`${resourceName} update must be a JSON object.`, 400);
  }

  const fields = Object.keys(body);
  if (fields.length === 0) {
    return new AppError(`At least one ${resourceName.toLowerCase()} field is required.`, 400);
  }

  const unsupportedField = fields.find((field) => !allowedFields.has(field));
  if (unsupportedField) {
    return new AppError(
      `Unsupported ${resourceName.toLowerCase()} field: ${unsupportedField}.`,
      400,
    );
  }

  return null;
}

function validateId(id, resourceName) {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    return new AppError(`Invalid ${resourceName} ID format.`, 400);
  }

  return null;
}

export const validateOfferingUpdate = (req, res, next) => {
  const idError = validateId(req.params.id, 'Course Offering');
  if (idError) return next(idError);

  const bodyError = validateUpdateBody(req.body, OFFERING_FIELDS, 'Course offering');
  if (bodyError) return next(bodyError);

  if (req.body.course !== undefined) {
    const courseIdError = validateId(req.body.course, 'Course');
    if (courseIdError) return next(courseIdError);
  }

  if (req.body.term !== undefined) {
    const termIdError = validateId(req.body.term, 'Academic Term');
    if (termIdError) return next(termIdError);
  }

  if (req.body.academicYear !== undefined && typeof req.body.academicYear !== 'string') {
    return next(new AppError('Academic year must be a string.', 400));
  }

  if (req.body.instructors !== undefined) {
    if (!Array.isArray(req.body.instructors)) {
      return next(new AppError('Instructors must be an array of IDs.', 400));
    }
    for (const instructorId of req.body.instructors) {
      const instructorIdError = validateId(instructorId, 'Instructor');
      if (instructorIdError) return next(instructorIdError);
    }
  }

  if (req.body.eligibleGroups !== undefined) {
    if (
      !Array.isArray(req.body.eligibleGroups) ||
      req.body.eligibleGroups.some((group) => typeof group !== 'string')
    ) {
      return next(new AppError('Eligible groups must be an array of strings.', 400));
    }
  }

  if (req.body.published !== undefined && typeof req.body.published !== 'boolean') {
    return next(new AppError('Published field must be a boolean value.', 400));
  }

  return next();
};

export const validateSlotUpdate = (req, res, next) => {
  const offeringIdError = validateId(req.params.id, 'Course Offering');
  if (offeringIdError) return next(offeringIdError);

  const slotIdError = validateId(req.params.slotId, 'Slot');
  if (slotIdError) return next(slotIdError);

  const bodyError = validateUpdateBody(req.body, SLOT_FIELDS, 'Slot');
  if (bodyError) return next(bodyError);

  if (req.body.assignedStudentsCount !== undefined) {
    return next(new AppError('Assigned student count is managed by the system.', 400));
  }

  return next();
};
