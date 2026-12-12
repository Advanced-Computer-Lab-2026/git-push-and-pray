import mongoose from 'mongoose';
import { OPPORTUNITY_CATEGORIES, OPPORTUNITY_PAY, OPPORTUNITY_STATUSES, OPPORTUNITY_TYPES } from '../constants/opportunity.js';

/**
 * Paid work pays within the allowed range; volunteering pays nothing. On a document `this` is the
 * document; in an update validator it is the query, so the type comes from the update itself.
 */
function validPay(pay) {
  const type = this instanceof mongoose.Query
    ? (this.getUpdate()?.$set?.type ?? this.getUpdate()?.type)
    : this.type;
  if (type === 'volunteer') return pay === 0;
  return Number.isFinite(pay) && pay >= OPPORTUNITY_PAY.min && pay <= OPPORTUNITY_PAY.max;
}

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
    type: { type: String, enum: OPPORTUNITY_TYPES, default: 'paid' },
    pay: {
      type: Number,
      required: true,
      validate: {
        validator: validPay,
        message: `pay must be between ${OPPORTUNITY_PAY.min} and ${OPPORTUNITY_PAY.max} EGP for paid work, and 0 for volunteering.`,
      },
    },
    places: { type: Number, min: 1, default: null }, // null = no limit
    placesTaken: { type: Number, min: 0, default: 0 },
    status: { type: String, enum: OPPORTUNITY_STATUSES, default: 'open' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true },
);
opportunitySchema.index({ status: 1, startDate: 1 });

export default mongoose.models.Opportunity || mongoose.model('Opportunity', opportunitySchema);
