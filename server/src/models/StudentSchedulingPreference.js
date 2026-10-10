import mongoose from 'mongoose';

const VALID_WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

const slotSchema = new mongoose.Schema(
  {
    dayOfWeek: {
      type: String,
      required: true,
      trim: true,
      enum: VALID_WEEKDAYS,
    },
    startTime: { type: String, required: true, trim: true },
    endTime: { type: String, required: true, trim: true },
    isAvailable: { type: Boolean, default: true },
    priority: { type: Number, min: 1, default: 1 },
  },
  { _id: true }
);

const rankedPreferenceSchema = new mongoose.Schema(
  {
    label: { type: String, required: true, trim: true },
    priority: { type: Number, min: 1, default: 1 },
  },
  { _id: false }
);

const studentSchedulingPreferenceSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    preferredSlots: { type: [slotSchema], default: [] },
    preferredGroups: { type: [rankedPreferenceSchema], default: [] },
    desiredDaysOff: { type: [rankedPreferenceSchema], default: [] },
    notes: { type: String, trim: true, default: '' },
    notesPriority: { type: Number, min: 1, default: 1 },
    status: {
      type: String,
      enum: ['draft', 'submitted'],
      default: 'submitted',
    },
    hardConstraints: {
      type: [String],
      default: [
        'Mandatory courses',
        'Prerequisites',
        'Published offerings',
        'Capacity',
        'Timetable-clash rules',
        'Credit-hour limits',
        'Approved extra-hour rules',
      ],
    },
  },
  { timestamps: true }
);

studentSchedulingPreferenceSchema.index({ student: 1 }, { unique: true });

const StudentSchedulingPreference =
  mongoose.models.StudentSchedulingPreference ||
  mongoose.model('StudentSchedulingPreference', studentSchedulingPreferenceSchema, 'studentSchedulingPreferences');

export default StudentSchedulingPreference;
