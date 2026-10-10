import mongoose from 'mongoose';

const timeRangeSchema = new mongoose.Schema(
  {
    start: { type: String, required: true, trim: true },
    end: { type: String, required: true, trim: true },
  },
  { _id: false }
);

const preferencePrioritySchema = new mongoose.Schema(
  {
    priority: { type: Number, required: true, min: 1 },
    preferredDays: { type: [String], default: [] },
    avoidedDays: { type: [String], default: [] },
    preferredTimeRanges: { type: [timeRangeSchema], default: [] },
    avoidedTimeRanges: { type: [timeRangeSchema], default: [] },
    preferredGroups: { type: [String], default: [] },
    desiredDaysOff: { type: [String], default: [] },
    note: { type: String, trim: true, maxlength: 1000 },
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
    preferences: { type: [preferencePrioritySchema], default: [] },
  },
  { timestamps: true }
);

schedulingPreferenceSchema.index({ student: 1, term: 1 }, { unique: true });

export default mongoose.model('SchedulingPreference', schedulingPreferenceSchema);
