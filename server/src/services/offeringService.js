import mongoose from 'mongoose';
import AcademicTerm from '../models/AcademicTerm.js';
import Course from '../models/Course.js';
import CourseOffering from '../models/CourseOffering.js';
import Schedule from '../models/Schedule.js';
import User from '../models/User.js';
import { AppError } from '../utils/AppError.js';

const offeringPopulation = [
  { path: 'course', select: 'code name creditHours courseType faculty major recommendedSemester offeringSeasons' },
  { path: 'term', select: 'academicYear season dates status' },
  { path: 'instructors', select: 'fullName email role' },
];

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

function addOfferingFilters(filter, query) {
  for (const field of ['term', 'course']) {
    if (query[field] !== undefined) {
      validateId(query[field], field === 'term' ? 'Academic Term' : 'Course');
      filter[field] = query[field];
    }
  }

  if (query.published !== undefined) {
    if (query.published !== 'true' && query.published !== 'false' &&
      query.published !== true && query.published !== false) {
      throw new AppError('Published filter must be true or false.', 400);
    }
    filter.published = query.published === true || query.published === 'true';
  }
}

export const offeringService = {
  async createCourseOffering(data) {
    const {
      course: courseId,
      term: termId,
      academicYear,
      instructors = [],
      eligibleGroups = [],
      published = false,
      slots = [],
    } = data;

    const [course, term] = await Promise.all([
      Course.findById(courseId),
      AcademicTerm.findById(termId),
    ]);
    if (!course) {
      throw new AppError('Course not found in the catalogue.', 404);
    }
    if (!term) {
      throw new AppError('Academic term not found.', 404);
    }

    if (instructors.length) {
      const instructorCount = await User.countDocuments({ _id: { $in: instructors } });
      if (instructorCount !== instructors.length) {
        throw new AppError('One or more selected instructors were not found.', 400);
      }
    }

    if (await CourseOffering.exists({ course: courseId, term: termId })) {
      throw new AppError(
        'A course offering already exists for this course in the selected term.',
        409,
      );
    }

    const offering = await CourseOffering.create({
      course: courseId,
      term: termId,
      academicYear: academicYear || term.academicYear,
      instructors,
      eligibleGroups,
      published,
      slots: slots.map((slot) => ({
        componentType: slot.componentType,
        groupNumber: slot.groupNumber.trim(),
        day: slot.day,
        startTime: slot.startTime,
        endTime: slot.endTime,
        location: slot.location.trim(),
        capacity: Number(slot.capacity),
        assignedStudentsCount: Number(slot.assignedStudentsCount ?? 0),
      })),
    });

    return offering.populate(offeringPopulation);
  },

  async getFormOptions() {
    const [courses, terms, instructors] = await Promise.all([
      Course.find()
        .select('code name creditHours courseType faculty major recommendedSemester offeringSeasons')
        .sort({ code: 1 }),
      AcademicTerm.find()
        .select('academicYear season dates status')
        .sort({ 'dates.termStart': -1 }),
      User.find().select('fullName email role').sort({ fullName: 1 }),
    ]);

    return { courses, terms, instructors };
  },

  async getCourseOfferings(query = {}) {
    const filter = {};
    addOfferingFilters(filter, query);

    return CourseOffering.find(filter).populate(offeringPopulation).sort({ createdAt: -1 });
  },

  async getPublishedCourseOfferings(query = {}) {
    const filter = { published: true };
    if (query.term !== undefined) {
      validateId(query.term, 'Academic Term');
      filter.term = query.term;
    }
    if (query.course !== undefined) {
      validateId(query.course, 'Course');
      filter.course = query.course;
    }

    return CourseOffering.find(filter).populate(offeringPopulation).sort({ createdAt: -1 });
  },

  async getCourseOfferingById(id) {
    validateId(id, 'Course Offering');

    const offering = await CourseOffering.findById(id).populate(offeringPopulation);
    if (!offering) {
      throw new AppError('Course offering not found.', 404);
    }

    return offering;
  },

  async setCourseOfferingPublication(id, published) {
    validateId(id, 'Course Offering');

    const offering = await CourseOffering.findById(id);
    if (!offering) {
      throw new AppError('Course offering not found.', 404);
    }

    if (offering.published === published) {
      return offering.populate(offeringPopulation);
    }

    if (!published) {
      const hasActiveOrProcessedSchedule = await Schedule.exists({
        status: { $in: [/^active$/i, /^processed$/i] },
        entries: { $elemMatch: { courseOffering: offering._id } },
      });

      if (hasActiveOrProcessedSchedule) {
        throw new AppError(
          'Course offering cannot be unpublished while it is used by an active or processed schedule.',
          409,
        );
      }
    }

    const updatedOffering = await CourseOffering.findOneAndUpdate(
      { _id: offering._id, published: offering.published },
      { $set: { published } },
      { new: true, runValidators: true },
    ).populate(offeringPopulation);

    if (!updatedOffering) {
      throw new AppError(
        'Course offering publication status changed concurrently. Refresh and try again.',
        409,
      );
    }

    return updatedOffering;
  },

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
