import mongoose from 'mongoose';
import AcademicTerm from '../models/AcademicTerm.js';
import Course from '../models/Course.js';
import CourseOffering from '../models/CourseOffering.js';
import User from '../models/User.js';
import { AppError } from '../utils/AppError.js';

export const offeringService = {
  async createCourseOffering(data) {
    const { course, term, academicYear, instructors, eligibleGroups, published, slots } = data;

    // Dependency check (Requirement 18): Course must exist in catalogue
    const courseDoc = await Course.findById(course);
    if (!courseDoc) {
      throw new AppError('Referenced course does not exist in catalogue.', 404);
    }

    // Dependency check (Requirement 16): AcademicTerm must exist
    const termDoc = await AcademicTerm.findById(term);
    if (!termDoc) {
      throw new AppError('Referenced academic term does not exist.', 404);
    }

    // Optional instructors validation
    if (instructors && instructors.length > 0) {
      const existingInstructorsCount = await User.countDocuments({
        _id: { $in: instructors },
      });
      if (existingInstructorsCount !== instructors.length) {
        throw new AppError('One or more referenced instructors do not exist.', 404);
      }
    }

    // Uniqueness check: A catalogue course delivered in one academic term is unique per term
    const existingOffering = await CourseOffering.findOne({ course, term });
    if (existingOffering) {
      throw new AppError(
        'A course offering already exists for this course in the selected term.',
        409,
      );
    }

    // Normalize slots
    const normalizedSlots = (slots || []).map((s) => ({
      componentType: (s.componentType || s.type || '').toLowerCase().trim(),
      groupNumber: s.groupNumber.toString().trim(),
      day: s.day,
      startTime: s.startTime.toString().trim(),
      endTime: s.endTime.toString().trim(),
      location: (s.location || s.room || '').trim(),
      capacity: Number(s.capacity ?? s.maxCapacity),
      assignedStudentsCount: Number(s.assignedStudentsCount ?? 0),
    }));

    const offering = await CourseOffering.create({
      course,
      term,
      academicYear: academicYear || termDoc.academicYear,
      instructors: instructors || [],
      eligibleGroups: eligibleGroups || [],
      published: Boolean(published),
      slots: normalizedSlots,
    });

    return offering.populate([
      { path: 'course', select: 'code name creditHours courseType faculty recommendedSemester' },
      { path: 'term', select: 'academicYear season dates' },
      { path: 'instructors', select: 'fullName email role' },
    ]);
  },

  async getCourseOfferings(query = {}) {
    const filter = {};
    if (query.term && mongoose.Types.ObjectId.isValid(query.term)) {
      filter.term = query.term;
    }
    if (query.course && mongoose.Types.ObjectId.isValid(query.course)) {
      filter.course = query.course;
    }
    if (query.published !== undefined) {
      filter.published = query.published === 'true' || query.published === true;
    }

    return CourseOffering.find(filter)
      .populate([
        { path: 'course', select: 'code name creditHours courseType faculty recommendedSemester' },
        { path: 'term', select: 'academicYear season dates' },
        { path: 'instructors', select: 'fullName email role' },
      ])
      .sort({ createdAt: -1 });
  },

  async getCourseOfferingById(id) {
    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new AppError('Invalid Course Offering ID format.', 400);
    }

    const offering = await CourseOffering.findById(id).populate([
      { path: 'course', select: 'code name creditHours courseType faculty recommendedSemester' },
      { path: 'term', select: 'academicYear season dates' },
      { path: 'instructors', select: 'fullName email role' },
    ]);

    if (!offering) {
      throw new AppError('Course offering not found.', 404);
    }

    return offering;
  },

  async getFormOptions() {
    const [courses, terms, instructors] = await Promise.all([
      Course.find()
        .select('code name creditHours faculty recommendedSemester offeringSeasons')
        .sort({ code: 1 }),
      AcademicTerm.find()
        .select('academicYear season dates')
        .sort({ 'dates.termStart': -1 }),
      User.find()
        .select('fullName email role')
        .sort({ fullName: 1 }),
    ]);

    return { courses, terms, instructors };
  },
};

