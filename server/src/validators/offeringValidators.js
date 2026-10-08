import mongoose from 'mongoose';
import { AppError } from '../utils/AppError.js';

const VALID_DAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
const VALID_SLOT_TYPES = ['lecture', 'tutorial', 'lab'];

export const validateCreateOffering = (req, res, next) => {
  const { course, term, instructors, eligibleGroups, published, slots } = req.body;

  if (!course) {
    return next(new AppError('Course ID is required.', 400));
  }
  if (!mongoose.Types.ObjectId.isValid(course)) {
    return next(new AppError('Invalid Course ID format.', 400));
  }

  if (!term) {
    return next(new AppError('Academic Term ID is required.', 400));
  }
  if (!mongoose.Types.ObjectId.isValid(term)) {
    return next(new AppError('Invalid Academic Term ID format.', 400));
  }

  if (instructors !== undefined) {
    if (!Array.isArray(instructors)) {
      return next(new AppError('Instructors must be an array of IDs.', 400));
    }
    for (const instId of instructors) {
      if (!mongoose.Types.ObjectId.isValid(instId)) {
        return next(new AppError(`Invalid instructor ID format: ${instId}`, 400));
      }
    }
  }

  if (eligibleGroups !== undefined && !Array.isArray(eligibleGroups)) {
    return next(new AppError('Eligible groups must be an array of strings.', 400));
  }

  if (published !== undefined && typeof published !== 'boolean') {
    return next(new AppError('Published field must be a boolean value.', 400));
  }

  if (slots !== undefined) {
    if (!Array.isArray(slots)) {
      return next(new AppError('Slots must be an array.', 400));
    }

    for (let i = 0; i < slots.length; i++) {
      const slot = slots[i];
      const slotType = (slot.componentType || slot.type || '').toString().toLowerCase().trim();
      if (!VALID_SLOT_TYPES.includes(slotType)) {
        return next(
          new AppError(
            `Slot ${i + 1}: type must be one of 'lecture', 'tutorial', or 'lab'.`,
            400,
          ),
        );
      }

      if (!slot.groupNumber || slot.groupNumber.toString().trim() === '') {
        return next(new AppError(`Slot ${i + 1}: groupNumber is required.`, 400));
      }

      const day = (slot.day || '').toString().trim();
      const matchedDay = VALID_DAYS.find((d) => d.toLowerCase() === day.toLowerCase());
      if (!matchedDay) {
        return next(
          new AppError(
            `Slot ${i + 1}: day must be one of Saturday, Sunday, Monday, Tuesday, Wednesday, Thursday, Friday.`,
            400,
          ),
        );
      }
      slot.day = matchedDay;

      if (!slot.startTime || slot.startTime.toString().trim() === '') {
        return next(new AppError(`Slot ${i + 1}: startTime is required.`, 400));
      }

      if (!slot.endTime || slot.endTime.toString().trim() === '') {
        return next(new AppError(`Slot ${i + 1}: endTime is required.`, 400));
      }

      const room = (slot.location || slot.room || '').toString().trim();
      if (!room) {
        return next(new AppError(`Slot ${i + 1}: room/location is required.`, 400));
      }

      const capacity = Number(slot.capacity ?? slot.maxCapacity);
      if (isNaN(capacity) || capacity < 1) {
        return next(new AppError(`Slot ${i + 1}: maximum capacity must be at least 1.`, 400));
      }

      if (slot.assignedStudentsCount !== undefined) {
        const assigned = Number(slot.assignedStudentsCount);
        if (isNaN(assigned) || assigned < 0) {
          return next(
            new AppError(`Slot ${i + 1}: assignedStudentsCount cannot be negative.`, 400),
          );
        }
      }
    }
  }

  return next();
};
