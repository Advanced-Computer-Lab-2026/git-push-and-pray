import mongoose from 'mongoose';
import { EXTRA_HOURS_CURRENCY } from '../constants/extraHours.js';

/**
 * ExtraHoursDeferredCharge (Reqs 92, 94, 97-102): records an outstanding deferred charge
 * linked to the student's next university installment when an approved extra-hours request
 * is confirmed for deferred settlement.
 *
 * Rule (Req 92): Confirmation creates an outstanding deferred charge linked to the next
 * installment and immediately activates the approved hours and courses. The amount must
 * NOT also be charged to the wallet or gateway.
 */
const extraHoursDeferredChargeSchema = new mongoose.Schema(
  {
    request: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ExtraHoursRequest',
      required: true,
      unique: true,
      index: true,
    },
    student: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    studentProfile: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'StudentProfile',
      required: true,
      index: true,
    },
    term: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AcademicTerm',
      default: null,
    },
    installmentLabel: {
      type: String,
      required: true,
      trim: true,
    },
    amountDue: {
      type: Number,
      required: true,
      min: 0.01,
    },
    currency: {
      type: String,
      enum: [EXTRA_HOURS_CURRENCY],
      default: EXTRA_HOURS_CURRENCY,
    },
    status: {
      type: String,
      enum: ['outstanding', 'settled', 'cancelled'],
      default: 'outstanding',
    },
    deferredChargeReference: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    confirmedAt: {
      type: Date,
      default: Date.now,
    },
    cancelledAt: {
      type: Date,
      default: null,
    },
    cancelledBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    cancelReason: {
      type: String,
      trim: true,
      default: '',
    },
  },
  { timestamps: true, collection: 'extrahoursdeferredcharges' },
);

export default
  mongoose.models.ExtraHoursDeferredCharge ||
  mongoose.model('ExtraHoursDeferredCharge', extraHoursDeferredChargeSchema);
