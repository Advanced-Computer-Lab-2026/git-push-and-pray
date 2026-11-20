import mongoose from 'mongoose';

const calendarOAuthStateSchema = new mongoose.Schema(
  {
    _id: { type: String },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    provider: { type: String, enum: ['google', 'microsoft'], required: true },
    encryptedCodeVerifier: { type: String, required: true, select: false },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true, collection: 'calendaroauthstates' },
);

calendarOAuthStateSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export default mongoose.models.CalendarOAuthState ||
  mongoose.model('CalendarOAuthState', calendarOAuthStateSchema);
