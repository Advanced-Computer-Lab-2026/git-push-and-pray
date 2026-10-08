import mongoose from 'mongoose';
import { ALLOWED_COURSE_TYPES, ALLOWED_FACULTIES } from '../constants/courseImport.js';

const courseSchema = new mongoose.Schema(
  {
    code: { type: String, required: true },
    /** Lowercased, whitespace-normalised code. Unique even under concurrent imports. */
    codeKey: { type: String, required: true, unique: true },
    name: { type: String, required: true, maxlength: 120 },
    creditHours: { type: Number, required: true },
    courseType: { type: String, enum: ALLOWED_COURSE_TYPES, required: true },
    faculty: { type: String, enum: ALLOWED_FACULTIES, required: true },
    recommendedSemester: { type: Number, default: null },
    offeringSeason: { type: String },
    offeringSeasons: [String],
    prerequisites: [{ type: String }],
  },
  { timestamps: true }
);

courseSchema.index({ code: 1 }, { unique: true });

export default mongoose.model('Course', courseSchema);
