import mongoose from 'mongoose';
import { OPPORTUNITY_CATEGORIES, OPPORTUNITY_PAY, OPPORTUNITY_STATUSES } from '../constants/opportunity.js';

const opportunitySchema = new mongoose.Schema(
  {
    title: { type: String, trim: true, required: true, maxlength: 120 },
    department: { type: String, trim: true, required: true, maxlength: 120 },
    category: { type: String, enum: OPPORTUNITY_CATEGORIES, required: true },
    description: { type: String, trim: true, required: true, maxlength: 2000 },
    commitment: { type: String, trim: true, maxlength: 160, default: '' }, // e.g. "Two afternoons a week"
    // Both dates are stored at 00:00 UTC. endDate is the last working day, so it is included.
    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },
    pay: { type: Number, min: OPPORTUNITY_PAY.min, max: OPPORTUNITY_PAY.max, required: true },
    places: { type: Number, min: 1, default: null }, // null = no limit
    placesTaken: { type: Number, min: 0, default: 0 },
    status: { type: String, enum: OPPORTUNITY_STATUSES, default: 'open' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true },
);
opportunitySchema.index({ status: 1, startDate: 1 });

export default mongoose.models.Opportunity || mongoose.model('Opportunity', opportunitySchema);
