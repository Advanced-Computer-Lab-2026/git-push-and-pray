import mongoose from 'mongoose';

const courseSchema = new mongoose.Schema(
  {
    code: {
      type: String,
      required: [true, 'Course code is required (e.g., CSEN 102)'],
      unique: true,
      trim: true,
      uppercase: true,
    },
    name: {
      type: String,
      required: [true, 'Course name is required'],
      trim: true,
    },
    creditHours: {
      type: Number,
      required: [true, 'Credit hours (or total hours) is required'],
      min: [1, 'Credit hours must be at least 1'],
      default: 4,
    },
    lectureHours: {
      type: Number,
      default: 2,
      min: 0,
    },
    tutorialHours: {
      type: Number,
      default: 2,
      min: 0,
    },
    labHours: {
      type: Number,
      default: 0,
      min: 0,
    },
    courseType: {
      type: String,
      required: [true, 'Course type is required (core, elective, huma)'],
      enum: ['core', 'elective', 'huma', 'Core', 'Elective', 'Humanities'],
      default: 'core',
    },
    faculty: {
      type: String,
      default: 'MET',
      trim: true,
    },
    major: {
      type: String,
      default: 'All', // e.g. CS, DMET, All, etc.
      trim: true,
    },
    recommendedSemester: {
      type: Number,
      min: 1,
      max: 10,
      default: 1,
    },
    offeringSeasons: {
      type: [String],
      enum: ['Winter', 'Spring', 'Summer', 'Fall', 'Autumn'],
      default: ['Winter', 'Spring'],
    },
    prerequisites: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Course',
      },
    ],
    description: {
      type: String,
      default: '',
      trim: true,
    },
  },
  { timestamps: true }
);

courseSchema.index({ faculty: 1, major: 1, recommendedSemester: 1 });

export default mongoose.model('Course', courseSchema);
