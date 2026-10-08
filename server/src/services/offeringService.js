import mongoose from 'mongoose';
import CourseOffering from '../models/CourseOffering.js';
import { AppError } from '../utils/AppError.js';

const offeringPopulation = [
  {
    path: 'course',
    select: 'code name creditHours lectureHours tutorialHours labHours courseType faculty major recommendedSemester',
  },
  {
    path: 'term',
    select: 'academicYear season dates status',
  },
  {
    path: 'instructors',
    select: 'fullName email role',
  },
];

export const offeringService = {
  async getCourseOfferings(query = {}) {
    const filter = {};

    if (query.term !== undefined) {
      if (!mongoose.Types.ObjectId.isValid(query.term)) {
        throw new AppError('Invalid Academic Term ID format.', 400);
      }
      filter.term = query.term;
    }

    return CourseOffering.find(filter).populate(offeringPopulation).sort({ createdAt: -1 });
  },

  async getCourseOfferingById(id) {
    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new AppError('Invalid Course Offering ID format.', 400);
    }

    const offering = await CourseOffering.findById(id).populate(offeringPopulation);
    if (!offering) {
      throw new AppError('Course offering not found.', 404);
    }

    return offering;
  },
};
