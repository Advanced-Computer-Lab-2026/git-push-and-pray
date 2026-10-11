import mongoose from 'mongoose';

const termSchema = new mongoose.Schema(
  {
    academicYear: String,
    season: String,
    status: { type: String, enum: ['Upcoming', 'Active', 'Completed'], default: 'Upcoming' },
    // Reqs 16/17: actions are blocked after their deadline (advising: Req 57, swaps: Req 34 / Req 6)
    dates: {
      termStart: Date,
      termEnd: Date,
      teachingStart: Date,
      teachingEnd: Date,
      advisingDeadline: Date,
      normalSwapDeadline: Date,
    },
  },
  { timestamps: true },
);

export default mongoose.model('AcademicTerm', termSchema);
