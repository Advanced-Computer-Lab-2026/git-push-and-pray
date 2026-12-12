import mongoose from 'mongoose';
import { RISK_LEVELS } from '../config/riskConfig.js';

const riskSnapshotSchema = new mongoose.Schema(
  {
    studentProfile: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'StudentProfile',
      required: true,
    },
    dateKey: {
      type: String,
      required: true,
      trim: true,
    },
    score: {
      type: Number,
      required: true,
      min: 0,
      max: 100,
    },
    level: {
      type: String,
      enum: RISK_LEVELS,
      required: true,
    },
    signalKeys: {
      type: [String],
      default: [],
    },
  },
  { timestamps: true },
);

riskSnapshotSchema.index({ studentProfile: 1, dateKey: 1 }, { unique: true });
riskSnapshotSchema.index({ studentProfile: 1, dateKey: -1 });

export default mongoose.models.RiskSnapshot || mongoose.model('RiskSnapshot', riskSnapshotSchema);
