import mongoose from 'mongoose';

const courseRecordSchema = new mongoose.Schema(
  {
    student: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'StudentProfile',
      required: true,
    },
    course: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Course',
      required: true,
    },
    term: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AcademicTerm',
      required: true,
    },
    attemptType: {
      type: String,
      enum: ['regular', 'first-makeup', 'second-makeup'],
      default: 'regular',
      required: true,
    },
    gradePercentage: {
      type: Number,
      min: 0,
      max: 100,
      default: null,
    },
    mandatoryReasons: {
      type: [{ type: String, enum: ['failed', 'unattended'] }],
      default: [],
    },
  },
  { timestamps: true },
);

// Keep regular and makeup results separate while preventing duplicate attempts.
courseRecordSchema.index(
  { student: 1, course: 1, term: 1, attemptType: 1 },
  { unique: true },
);

export default mongoose.model('CourseRecord', courseRecordSchema);
