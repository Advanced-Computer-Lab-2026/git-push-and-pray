import mongoose from 'mongoose';

const calendarIntegrationSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    provider: { type: String, enum: ['google', 'microsoft'], required: true },
    encryptedTokens: { type: String, required: true, select: false },
    scopes: { type: [String], default: [] },
    tokenExpiresAt: { type: Date, default: null },
    events: {
      type: [
        new mongoose.Schema(
          {
            key: { type: String, required: true },
            providerEventId: { type: String, required: true },
          },
          { _id: false },
        ),
      ],
      default: [],
    },
    lastSyncedAt: { type: Date, default: null },
    lastSyncedSchedule: { type: mongoose.Schema.Types.ObjectId, ref: 'StudentSchedule', default: null },
    lastSyncedTerm: { type: mongoose.Schema.Types.ObjectId, ref: 'AcademicTerm', default: null },
  },
  { timestamps: true, collection: 'calendarintegrations' },
);

calendarIntegrationSchema.index({ user: 1, provider: 1 }, { unique: true });

export default mongoose.models.CalendarIntegration ||
  mongoose.model('CalendarIntegration', calendarIntegrationSchema);
