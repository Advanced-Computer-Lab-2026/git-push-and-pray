import mongoose from 'mongoose';
import { scheduledCourseSchema, termSchema } from '../utils/scheduleSchemas.js';

const { ObjectId } = mongoose.Schema.Types;

const studentScheduleSchema = new mongoose.Schema(
  {
    student: { type: ObjectId, ref: 'User', required: true },
    studentProfile: { type: ObjectId, ref: 'StudentProfile', required: true },
    term: { type: termSchema, required: true },
    termId: { type: ObjectId, ref: 'AcademicTerm', required: true },
    template: { type: ObjectId, ref: 'ScheduleTemplate' },
    groupNumber: { type: String, required: true, trim: true },
    status: { type: String, default: 'Processed' },
    courses: { type: [scheduledCourseSchema], default: [] },
  },
  { timestamps: true },
);

studentScheduleSchema.index({ studentProfile: 1, termId: 1 }, { unique: true });

export default mongoose.models.StudentSchedule || mongoose.model('StudentSchedule', studentScheduleSchema);
