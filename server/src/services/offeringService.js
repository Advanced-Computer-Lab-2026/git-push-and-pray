import mongoose from 'mongoose';
import AcademicTerm from '../models/AcademicTerm.js';
import Course from '../models/Course.js';
import CourseOffering from '../models/CourseOffering.js';
import Schedule from '../models/Schedule.js';
import User from '../models/User.js';
import { ROLES } from '../constants/roles.js';
import { AppError } from '../utils/AppError.js';

// Teaching staff that may be assigned as instructors.
const STAFF_ROLES = [ROLES.ADVISOR, ROLES.COORDINATOR, ROLES.ADMINISTRATOR];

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

const SLOT_TYPES = ['lecture', 'tutorial', 'lab'];
const DAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

function normalizeDay(day) {
  return DAYS.find((validDay) => validDay.toLowerCase() === String(day).toLowerCase());
}

function timeToMinutes(value) {
  if (!TIME_PATTERN.test(value || '')) return null;
  const [hours, minutes] = value.split(':').map(Number);
  return hours * 60 + minutes;
}

function slotsOverlap(first, second) {
  const firstStart = timeToMinutes(first.startTime);
  const firstEnd = timeToMinutes(first.endTime);
  const secondStart = timeToMinutes(second.startTime);
  const secondEnd = timeToMinutes(second.endTime);

  return (
    first.day === second.day &&
    firstStart !== null &&
    firstEnd !== null &&
    secondStart !== null &&
    secondEnd !== null &&
    firstStart < secondEnd &&
    secondStart < firstEnd
  );
}

function hasSharedInstructor(firstInstructors, secondInstructors) {
  const assigned = new Set(firstInstructors.map((instructor) => instructor.toString()));
  return secondInstructors.some((instructor) => assigned.has(instructor.toString()));
}

function conflictForSlots(first, second, instructorsConflict) {
  if (!slotsOverlap(first, second)) return null;

  const firstRoom = String(first.location || first.room || '')
    .trim()
    .toLowerCase();
  const secondRoom = String(second.location || second.room || '')
    .trim()
    .toLowerCase();
  if (firstRoom && firstRoom === secondRoom) {
    return `Room ${first.location || first.room} is already booked for an overlapping slot.`;
  }

  if (instructorsConflict) {
    return 'An assigned instructor already has an overlapping slot in this academic term.';
  }

  return null;
}

function validateSlotValues(slot, currentSlot = {}) {
  const componentType = String(slot.componentType ?? slot.type ?? '')
    .trim()
    .toLowerCase();
  if (!SLOT_TYPES.includes(componentType)) {
    throw new AppError('Slot type must be lecture, tutorial, or lab.', 400);
  }

  const groupNumber = String(slot.groupNumber ?? '').trim();
  if (!groupNumber) {
    throw new AppError('Group number is required.', 400);
  }

  const day = normalizeDay(slot.day);
  if (!day) {
    throw new AppError('Slot day must be a valid day of the week.', 400);
  }

  const startTime = String(slot.startTime ?? '').trim();
  const endTime = String(slot.endTime ?? '').trim();
  const startMinutes = timeToMinutes(startTime);
  const endMinutes = timeToMinutes(endTime);
  if (startMinutes === null || endMinutes === null || startMinutes >= endMinutes) {
    throw new AppError(
      'Slot start and end times must be valid, and start must be before end.',
      400,
    );
  }

  const location = String(slot.location ?? slot.room ?? '').trim();
  if (!location) {
    throw new AppError('Slot room/location is required.', 400);
  }

  const capacity = Number(slot.capacity ?? slot.maxCapacity);
  if (!Number.isInteger(capacity) || capacity < 1) {
    throw new AppError('Slot capacity must be a whole number of at least 1.', 400);
  }

  const assignedStudentsCount = Number(currentSlot.assignedStudentsCount || 0);
  if (capacity < assignedStudentsCount) {
    throw new AppError(
      `Slot capacity cannot be less than its ${assignedStudentsCount} assigned students.`,
      409,
    );
  }

  return {
    componentType,
    groupNumber,
    day,
    startTime,
    endTime,
    location,
    capacity,
    assignedStudentsCount,
  };
}

function candidateSlotFromUpdate(currentSlot, updates) {
  const combined = {
    componentType: currentSlot.componentType,
    groupNumber: currentSlot.groupNumber,
    day: currentSlot.day,
    startTime: currentSlot.startTime,
    endTime: currentSlot.endTime,
    location: currentSlot.location,
    capacity: currentSlot.capacity,
    ...updates,
  };

  if (updates.type !== undefined && updates.componentType === undefined) {
    combined.componentType = updates.type;
  }
  if (updates.room !== undefined && updates.location === undefined) {
    combined.location = updates.room;
  }
  if (updates.maxCapacity !== undefined && updates.capacity === undefined) {
    combined.capacity = updates.maxCapacity;
  }

  return validateSlotValues(combined, currentSlot);
}

async function assertNoTimetableConflicts(offeringId, termId, instructors, slots) {
  const otherOfferings = await CourseOffering.find({
    term: termId,
    _id: { $ne: offeringId },
  }).select('instructors slots');

  const instructorIds = [
    ...new Set(
      [...instructors, ...otherOfferings.flatMap((offering) => offering.instructors || [])]
        .map(String),
    ),
  ];
  const existingInstructorIds = instructorIds.length
    ? new Set((await User.distinct('_id', { _id: { $in: instructorIds } })).map(String))
    : new Set();
  const assignedInstructors = instructors.filter((instructor) =>
    existingInstructorIds.has(instructor.toString()),
  );

  for (const offering of otherOfferings) {
    const existingInstructors = (offering.instructors || []).filter((instructor) =>
      existingInstructorIds.has(instructor.toString()),
    );
    for (const candidateSlot of slots) {
      for (const existingSlot of offering.slots) {
        const conflict = conflictForSlots(
          candidateSlot,
          existingSlot,
          hasSharedInstructor(assignedInstructors, existingInstructors),
        );
        if (conflict) throw new AppError(conflict, 409);
      }
    }
  }

  // Within the same offering, only flag room double-bookings.
  // Instructor conflicts are intentionally ignored here — it is normal for the same
  // instructor to teach the lecture, tutorial, and lab of the same course offering.
  for (let firstIndex = 0; firstIndex < slots.length; firstIndex += 1) {
    for (let secondIndex = firstIndex + 1; secondIndex < slots.length; secondIndex += 1) {
      const conflict = conflictForSlots(
        slots[firstIndex],
        slots[secondIndex],
        false, // never treat instructor overlap as a conflict within the same offering
      );
      if (conflict) throw new AppError(conflict, 409);
    }
  }
}

// Req 27: unpublishing is blocked while an active or processed schedule uses the offering.
async function assertCanUnpublish(offering) {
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

async function validateOfferingReferences(offering, updates) {
  if (updates.course !== undefined) {
    const courseExists = await Course.exists({ _id: updates.course });
    if (!courseExists) throw new AppError('Referenced course does not exist in catalogue.', 404);
    offering.course = updates.course;
  }

  if (updates.term !== undefined) {
    const term = await AcademicTerm.findById(updates.term);
    if (!term) throw new AppError('Referenced academic term does not exist.', 404);
    offering.term = term._id;
    if (updates.academicYear === undefined) offering.academicYear = term.academicYear;
  }

  if (updates.instructors !== undefined && updates.instructors.length > 0) {
    const existingCount = await User.countDocuments({ _id: { $in: updates.instructors }, role: { $in: STAFF_ROLES } });
    if (existingCount !== new Set(updates.instructors.map(String)).size) {
      throw new AppError('One or more referenced instructors do not exist.', 404);
    }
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
      const instructorCount = await User.countDocuments({ _id: { $in: instructors }, role: { $in: STAFF_ROLES } });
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
      // Instructors are teaching staff; students are never offered as instructors.
      User.find({ role: { $in: STAFF_ROLES } })
        .select('fullName email role')
        .sort({ fullName: 1 }),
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

    if (!published) await assertCanUnpublish(offering);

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

  async updateCourseOffering(id, updates) {
    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new AppError('Invalid Course Offering ID format.', 400);
    }

    const offering = await CourseOffering.findById(id);
    if (!offering) throw new AppError('Course offering not found.', 404);

    await validateOfferingReferences(offering, updates);

    if (updates.academicYear !== undefined) {
      const academicYear = updates.academicYear.trim();
      if (!academicYear) throw new AppError('Academic year cannot be empty.', 400);
      offering.academicYear = academicYear;
    }
    if (updates.instructors !== undefined) offering.instructors = updates.instructors;
    if (updates.eligibleGroups !== undefined) {
      offering.eligibleGroups = updates.eligibleGroups.map((group) => group.trim()).filter(Boolean);
    }
    if (updates.published !== undefined) {
      if (offering.published && updates.published === false) await assertCanUnpublish(offering);
      offering.published = updates.published;
    }

    const duplicate = await CourseOffering.exists({
      _id: { $ne: offering._id },
      course: offering.course,
      term: offering.term,
    });
    if (duplicate) {
      throw new AppError(
        'A course offering already exists for this course in the selected term.',
        409,
      );
    }

    await assertNoTimetableConflicts(
      offering._id,
      offering.term,
      offering.instructors || [],
      offering.slots || [],
    );

    await offering.save();
    return offering.populate(offeringPopulation);
  },

  async updateCourseOfferingSlot(offeringId, slotId, updates) {
    if (!mongoose.Types.ObjectId.isValid(offeringId)) {
      throw new AppError('Invalid Course Offering ID format.', 400);
    }
    if (!mongoose.Types.ObjectId.isValid(slotId)) {
      throw new AppError('Invalid Slot ID format.', 400);
    }

    const offering = await CourseOffering.findById(offeringId);
    if (!offering) throw new AppError('Course offering not found.', 404);

    const slot = offering.slots.id(slotId);
    if (!slot) throw new AppError('Course offering slot not found.', 404);

    const candidateSlot = candidateSlotFromUpdate(slot, updates);
    const proposedSlots = offering.slots.map((existingSlot) =>
      existingSlot._id.equals(slot._id) ? candidateSlot : existingSlot.toObject(),
    );

    await assertNoTimetableConflicts(
      offering._id,
      offering.term,
      offering.instructors || [],
      proposedSlots,
    );

    Object.assign(slot, candidateSlot);
    await offering.save();
    return offering.populate(offeringPopulation);
  },
};
