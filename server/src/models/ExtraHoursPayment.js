import mongoose from 'mongoose';
import { EXTRA_HOURS_CURRENCY } from '../constants/extraHours.js';

/**
 * ExtraHoursPayment (Reqs 91, 93, 94, 97-102): records a wallet or sandbox payment-gateway
 * payment attempt for an approved extra-hours request.
 *
 * Security rule (Req 91): NEVER store card numbers, CVVs or gateway passwords.
 * Only a masked last-4 reference / transaction reference and method are stored.
 */
const extraHoursPaymentSchema = new mongoose.Schema(
  {
    request: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ExtraHoursRequest',
      required: true,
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
    method: {
      type: String,
      enum: ['wallet', 'gateway'],
      required: true,
    },
    amount: {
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
      enum: ['paid', 'failed', 'cancelled', 'refunded'],
      required: true,
    },
    transactionReference: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    cardLast4: {
      type: String,
      trim: true,
      default: null,
      match: [/^\d{4}$/, 'Only the last 4 digits may be stored.'],
    },
    paidAt: {
      type: Date,
      default: Date.now,
    },
    refundedAt: {
      type: Date,
      default: null,
    },
    refundedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    refundReason: {
      type: String,
      trim: true,
      default: '',
    },
  },
  { timestamps: true, collection: 'extrahourspayments' },
);

// Strictly strip any sensitive payment fields if ever passed accidentally.
extraHoursPaymentSchema.pre('validate', function stripSensitiveFields() {
  this.set('cardNumber', undefined, { strict: false });
  this.set('cvv', undefined, { strict: false });
  this.set('gatewayPassword', undefined, { strict: false });
});

export default
  mongoose.models.ExtraHoursPayment ||
  mongoose.model('ExtraHoursPayment', extraHoursPaymentSchema);
