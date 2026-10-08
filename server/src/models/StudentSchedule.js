import mongoose from 'mongoose';
import { scheduledCourseSchema, termSchema } from './scheduleSchemas.js';

// A student's schedule for one term. Reqs 33, 34 and 49 read the PROCESSED one.
const studentScheduleSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    term: { type: termSchema, required: true },
    // Standard schedule group number (Normal Students only)
    groupNumber: { type: String, trim: true },
    status: {
      type: String,
      enum: ['Draft', 'Ready for Student Review', 'Processed'],
      default: 'Draft',
    },
    version: { type: Number, default: 1 },
    courses: { type: [scheduledCourseSchema], default: [] },
    processedAt: { type: Date },
  },
  { timestamps: true },
);

studentScheduleSchema.index(
  { student: 1, 'term.academicYear': 1, 'term.season': 1 },
  { unique: true },
);

export default mongoose.models.StudentSchedule ||
  mongoose.model('StudentSchedule', studentScheduleSchema);
