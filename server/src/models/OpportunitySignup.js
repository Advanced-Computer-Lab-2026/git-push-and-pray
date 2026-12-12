import mongoose from 'mongoose';
import { SIGNUP_STATUS } from '../constants/opportunity.js';

const opportunitySignupSchema = new mongoose.Schema(
  {
    opportunity: { type: mongoose.Schema.Types.ObjectId, ref: 'Opportunity', required: true },
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    status: { type: String, enum: Object.values(SIGNUP_STATUS), default: SIGNUP_STATUS.ACTIVE },
    optedOutAt: { type: Date, default: null },
    decidedAt: { type: Date, default: null },
    decidedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true },
);
// Duplicate guard: one active sign-up per student and opportunity. Opted-out records stay as history.
opportunitySignupSchema.index(
  { opportunity: 1, student: 1 },
  { unique: true, partialFilterExpression: { status: SIGNUP_STATUS.ACTIVE } },
);
opportunitySignupSchema.index({ opportunity: 1, createdAt: 1 });
opportunitySignupSchema.index({ student: 1, createdAt: -1 });

export default mongoose.models.OpportunitySignup ||
  mongoose.model('OpportunitySignup', opportunitySignupSchema);
