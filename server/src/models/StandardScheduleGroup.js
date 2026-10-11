import mongoose from 'mongoose';
import { scheduledCourseSchema, termSchema } from '../utils/scheduleSchemas.js';

// Standard schedule template for Normal Students (created by the Coordinator, reqs 28-29).
// Req 34 searches these for groups whose course-code set matches the student's.
const standardScheduleGroupSchema = new mongoose.Schema(
  {
    term: { type: termSchema, required: true },
    major: { type: String, required: true, trim: true },
    semester: { type: Number, required: true, min: 1 },
    groupNumber: { type: String, required: true, trim: true },
    published: { type: Boolean, default: false },
    courses: { type: [scheduledCourseSchema], default: [] },
  },
  { timestamps: true },
);

standardScheduleGroupSchema.index(
  { 'term.academicYear': 1, 'term.season': 1, major: 1, semester: 1, groupNumber: 1 },
  { unique: true },
);

export default mongoose.models.StandardScheduleGroup ||
  mongoose.model('StandardScheduleGroup', standardScheduleGroupSchema);