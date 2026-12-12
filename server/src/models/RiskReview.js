import mongoose from 'mongoose';

const riskReviewSchema = new mongoose.Schema(
  {
    studentProfile: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'StudentProfile',
      required: true,
      unique: true,
    },
    student: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    reviewerName: {
      type: String,
      trim: true,
      default: '',
    },
    reviewerRole: {
      type: String,
      trim: true,
      default: '',
    },
    note: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: '',
    },
    snoozeUntil: {
      type: Date,
      default: null,
    },
    reviewedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { timestamps: true },
);

export default mongoose.models.RiskReview || mongoose.model('RiskReview', riskReviewSchema);
