import mongoose from 'mongoose';
import { GRADUATION_PLAN_DECISIONS, GRADUATION_PLAN_STATUSES } from '../constants/graduationPlan.js';

const graduationPlanSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'StudentProfile', required: true },
    advisor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    status: {
      type: String,
      enum: Object.values(GRADUATION_PLAN_STATUSES),
      default: GRADUATION_PLAN_STATUSES.DRAFT,
      required: true,
    },
    submittedAt: { type: Date, default: null },
    lastDecision: { type: String, enum: [...GRADUATION_PLAN_DECISIONS, null], default: null },
    responseNote: { type: String, trim: true, default: '' },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    reviewedAt: { type: Date, default: null },
  },
  {
    timestamps: true,
    // Req 107 owns plan-entry validation; preserve those fields until its workflow is integrated.
    strict: false,
  },
);

graduationPlanSchema.index({ status: 1, submittedAt: -1 });
graduationPlanSchema.index({ student: 1, status: 1 });
graduationPlanSchema.index({ advisor: 1, status: 1 });

export default mongoose.models.GraduationPlan || mongoose.model('GraduationPlan', graduationPlanSchema);
