import mongoose from 'mongoose';

const termSchema = new mongoose.Schema(
  {
    academicYear: {
      type: String,
      required: [true, 'Academic year is required (e.g., 2025/2026)'],
      trim: true,
    },
    season: {
      type: String,
      required: [true, 'Season is required'],
      enum: ['Winter', 'Spring', 'Summer', 'First Makeup', 'Second Makeup'],
    },
    dates: {
      termStart: { type: Date, required: [true, 'Term start date is required'] },
      termEnd: { type: Date, required: [true, 'Term end date is required'] },
      teachingStart: { type: Date, required: [true, 'Teaching start date is required'] },
      teachingEnd: { type: Date, required: [true, 'Teaching end date is required'] },
      advisingDeadline: { type: Date, required: [true, 'Advising deadline is required'] },
      normalSwapDeadline: { type: Date, required: [true, 'Normal-student swap deadline is required'] },
    },
    status: {
      type: String,
      enum: ['Active', 'Upcoming', 'Archived'],
      default: 'Upcoming',
    },
  },
  { timestamps: true }
);

termSchema.index({ academicYear: 1, season: 1 }, { unique: true });

export default mongoose.model('AcademicTerm', termSchema);
