import mongoose from 'mongoose';

const sessionSchema = new mongoose.Schema(
  {
    type: { type: String, enum: ['lecture', 'tutorial', 'lab'], required: true },
    day: { type: String, required: true },
    startTime: { type: String, required: true },
    endTime: { type: String, required: true },
    location: { type: String, default: '' },
  },
  { _id: false }
);

const scheduleGroupSchema = new mongoose.Schema(
  {
    term: { type: mongoose.Schema.Types.ObjectId, ref: 'AcademicTerm', required: true },
    course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
    groupNumber: { type: Number, required: true },
    isStandard: { type: Boolean, default: true },
    sessions: { type: [sessionSchema], default: [] },
  },
  { timestamps: true }
);

export default mongoose.model('ScheduleGroup', scheduleGroupSchema);