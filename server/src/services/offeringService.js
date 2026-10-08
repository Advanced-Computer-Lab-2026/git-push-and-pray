import mongoose from 'mongoose';
import CourseOffering from '../models/CourseOffering.js';
import Schedule from '../models/Schedule.js';
import { AppError } from '../utils/AppError.js';

function validateId(id, resourceName) {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new AppError(`Invalid ${resourceName} ID format.`, 400);
  }
}

function assignedSlotCount(offering) {
  return (offering.slots || []).reduce(
    (count, slot) => count + Number(slot.assignedStudentsCount || 0),
    0,
  );
}

export const offeringService = {
  async deleteCourseOffering(id) {
    validateId(id, 'Course Offering');

    const offering = await CourseOffering.findById(id);
    if (!offering) {
      throw new AppError('Course offering not found.', 404);
    }

    if (assignedSlotCount(offering) > 0) {
      throw new AppError(
        'Course offering cannot be deleted while one or more groups have assigned students.',
        409,
      );
    }

    const hasScheduleAssignments = await Schedule.exists({
      entries: { $elemMatch: { courseOffering: offering._id } },
    });
    if (hasScheduleAssignments) {
      throw new AppError(
        'Course offering cannot be deleted while students have it in their schedules. Move or remove those assignments first.',
        409,
      );
    }

    const result = await CourseOffering.deleteOne({
      _id: offering._id,
      slots: { $not: { $elemMatch: { assignedStudentsCount: { $gt: 0 } } } },
    });

    if (result.deletedCount !== 1) {
      throw new AppError(
        'Course offering could not be deleted because it has assigned students or was changed. Refresh and try again.',
        409,
      );
    }

    return { id: offering._id };
  },

  async deleteCourseOfferingSlot(offeringId, slotId) {
    validateId(offeringId, 'Course Offering');
    validateId(slotId, 'Slot');

    const offering = await CourseOffering.findById(offeringId);
    if (!offering) {
      throw new AppError('Course offering not found.', 404);
    }

    const slot = offering.slots.id(slotId);
    if (!slot) {
      throw new AppError('Course offering slot not found.', 404);
    }

    if (Number(slot.assignedStudentsCount || 0) > 0) {
      throw new AppError(
        'Course offering slot cannot be deleted while it has assigned students. Move or remove those assignments first.',
        409,
      );
    }

    const hasScheduleAssignments = await Schedule.exists({
      entries: {
        $elemMatch: {
          courseOffering: offering._id,
          assignedSlots: slot._id,
        },
      },
    });
    if (hasScheduleAssignments) {
      throw new AppError(
        'Course offering slot cannot be deleted while students have it in their schedules. Move or remove those assignments first.',
        409,
      );
    }

    const result = await CourseOffering.updateOne(
      {
        _id: offering._id,
        slots: {
          $elemMatch: {
            _id: slot._id,
            assignedStudentsCount: { $in: [null, 0] },
          },
        },
      },
      { $pull: { slots: { _id: slot._id } } },
    );

    if (result.modifiedCount !== 1) {
      throw new AppError(
        'Course offering slot could not be deleted because it has assigned students or was changed. Refresh and try again.',
        409,
      );
    }

    return { offeringId: offering._id, slotId: slot._id };
  },
};
