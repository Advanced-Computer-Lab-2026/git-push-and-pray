import mongoose from 'mongoose';
import { AppError } from '../utils/AppError.js';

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
