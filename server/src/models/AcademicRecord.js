import mongoose from 'mongoose';

// Order used when listing a year's results
export const RESULT_SEASONS = ['Winter', 'Spring', 'Summer', 'First Makeup', 'Second Makeup'];
export const ENROLLMENT_STATUSES = ['Passed', 'Failed', 'Current'];

const enrollmentSchema = new mongoose.Schema(
  {
    courseCode: { type: String, required: true, trim: true },
    courseName: { type: String, required: true, trim: true },
    creditHours: { type: Number, required: true, min: 0 },
    academicYear: { type: String, required: true, trim: true }, // e.g. '2025-2026'
    season: { type: String, enum: RESULT_SEASONS, required: true },
    status: { type: String, enum: ENROLLMENT_STATUSES, required: true },
    // Not set while the course is still Current
    grade: {
      type: String,
      trim: true,
      required: function gradeRequired() {
        return this.status !== 'Current';
      },
    },
  },
  { _id: false },
);

// One document per student holding every course attempt (reqs 54, 55, 56)
const academicRecordSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    enrollments: { type: [enrollmentSchema], default: [] },
  },
  { timestamps: true },
);

export default mongoose.models.AcademicRecord ||
  mongoose.model('AcademicRecord', academicRecordSchema);
