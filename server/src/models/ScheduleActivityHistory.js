import mongoose from 'mongoose';

const scheduleActivityHistorySchema = new mongoose.Schema(
  {
    schedule: { type: mongoose.Schema.Types.ObjectId, ref: 'Schedule', required: true, immutable: true },
    term: { type: mongoose.Schema.Types.ObjectId, ref: 'AcademicTerm', required: true, immutable: true },
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'StudentProfile', required: true, immutable: true },
    studentId: { type: String, required: true, trim: true, immutable: true },
    studentName: { type: String, required: true, trim: true, immutable: true },
    action: { type: String, enum: ['Processed', 'Reopened'], required: true, immutable: true },
    scheduleVersion: { type: Number, required: true, min: 1, immutable: true },
    staffMember: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, immutable: true },
    staffFullName: { type: String, required: true, trim: true, immutable: true },
    staffEmail: { type: String, required: true, trim: true, immutable: true },
    staffRole: { type: String, enum: ['Advisor', 'Coordinator'], required: true, immutable: true },
    timestamp: { type: Date, required: true, default: Date.now, immutable: true },
    reopeningReason: {
      type: String,
      trim: true,
      default: null,
      immutable: true,
      required: function requiredForReopen() {
        return this.action === 'Reopened';
      },
      maxlength: 1000,
    },
  },
  { collection: 'scheduleactivityhistories', timestamps: false },
);

scheduleActivityHistorySchema.index({ schedule: 1, scheduleVersion: 1 }, { unique: true });
scheduleActivityHistorySchema.index({ student: 1, timestamp: 1 });
scheduleActivityHistorySchema.index({ timestamp: -1 });

export default mongoose.models.ScheduleActivityHistory ||
  mongoose.model('ScheduleActivityHistory', scheduleActivityHistorySchema);
