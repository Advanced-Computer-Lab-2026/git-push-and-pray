import mongoose from 'mongoose';

const advisingDeadlineReminderSchema = new mongoose.Schema(
  {
    term: { type: mongoose.Schema.Types.ObjectId, ref: 'AcademicTerm', required: true },
    recipient: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    reminderWindow: { type: String, enum: ['48h', '24h'], required: true },
    sentAt: { type: Date, required: true, default: Date.now },
  },
  { timestamps: true, collection: 'advisingdeadlinereminders' },
);

advisingDeadlineReminderSchema.index({ term: 1, recipient: 1, reminderWindow: 1 }, { unique: true });

export default mongoose.models.AdvisingDeadlineReminder ||
  mongoose.model('AdvisingDeadlineReminder', advisingDeadlineReminderSchema);
