import mongoose from 'mongoose';

const preferenceItemSchema = new mongoose.Schema(
  {
    priority: { type: Number, required: true, min: 1 },
    type: {
      type: String,
      required: true,
      enum: [
        'preferred-day',
        'avoided-day',
        'preferred-time-range',
        'avoided-time-range',
        'preferred-group',
        'day-off',
      ],
    },
    day: { type: String, trim: true },
    timeRange: {
      start: { type: String, trim: true },
      end: { type: String, trim: true },
    },
    group: { type: String, trim: true },
  },
  { _id: false }
);

const schedulingPreferenceSchema = new mongoose.Schema(
  {
    student: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'StudentProfile',
      required: true,
    },
    term: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AcademicTerm',
      required: true,
    },
    preferences: { type: [preferenceItemSchema], default: [] },
    note: { type: String, trim: true, maxlength: 1000 },
  },
  { timestamps: true }
);

schedulingPreferenceSchema.index({ student: 1, term: 1 }, { unique: true });

export default mongoose.model('SchedulingPreference', schedulingPreferenceSchema);
