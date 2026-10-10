import mongoose from 'mongoose';
import { ALLOWED_COURSE_TYPES, ALLOWED_FACULTIES } from '../constants/courseImport.js';

const courseSchema = new mongoose.Schema(
  {
    code: { type: String, required: true },
    /** Lowercased, whitespace-normalised code. Unique even under concurrent imports. */
    codeKey: { type: String, required: true, unique: true },
    name: { type: String, required: true, maxlength: 120 },
    creditHours: { type: Number },
    lectureHours: { type: Number, min: 0, default: 0 },
    tutorialHours: { type: Number, min: 0, default: 0 },
    labHours: { type: Number, min: 0, default: 0 },
    courseType: { type: String, enum: ALLOWED_COURSE_TYPES },
    faculty: { type: String, enum: ALLOWED_FACULTIES },
    major: { type: String, trim: true, default: 'All' },
    recommendedSemester: { type: Number, default: null },
    offeringSeason: { type: String },
    offeringSeasons: [String],
    prerequisites: [{ type: String }],
    description: { type: String, trim: true, default: '' },
  },
  { timestamps: true }
);

courseSchema.pre('validate', function normalizeCodeKey() {
  if (!this.codeKey && this.code) {
    this.codeKey = String(this.code).trim().replace(/\s+/g, ' ').toLowerCase();
  }
});

courseSchema.index({ code: 1 }, { unique: true });

export default mongoose.model('Course', courseSchema);
