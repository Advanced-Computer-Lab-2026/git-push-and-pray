import mongoose from 'mongoose';
import {
  COORDINATOR_DECISIONS,
  EXTRA_HOURS_CURRENCY,
  EXTRA_HOURS_STATUSES,
  SETTLEMENT_OPTIONS,
  SETTLEMENT_STATUSES,
} from '../constants/extraHours.js';

/**
 * ExtraHoursRequest (Reqs 83-92): an Advisor asks for extra credit hours for an Advising Student,
 * the Coordinator approves/rejects it, and the student settles the approved amount.
 * Req 88 reads Coordinator-approved requests with their itemized cost.
 *
 * Stored in `extrahoursrequests`, the collection the schedule workflow (Req 81) already checks.
 */
const requestedCourseSchema = new mongoose.Schema(
  {
    course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', default: null },
    code: { type: String, required: true, trim: true },
    name: { type: String, required: true, trim: true },
    creditHours: { type: Number, required: true, min: 1 },
    // Repeated courses are charged at the repeated-course rate (Req 83).
    isRepeated: { type: Boolean, default: false },
    // Price is frozen when the request is created so later price changes do not alter it.
    pricePerHour: { type: Number, required: true, min: 0 },
    subtotal: { type: Number, required: true, min: 0 },
  },
  { _id: false },
);

const eligibilityCheckSchema = new mongoose.Schema(
  {
    rule: { type: String, required: true, trim: true },
    passed: { type: Boolean, required: true },
    detail: { type: String, trim: true, default: '' },
  },
  { _id: false },
);

const extraHoursRequestSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    studentProfile: { type: mongoose.Schema.Types.ObjectId, ref: 'StudentProfile', required: true },
    advisor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    term: { type: mongoose.Schema.Types.ObjectId, ref: 'AcademicTerm', default: null },
    courses: {
      type: [requestedCourseSchema],
      validate: [(value) => Array.isArray(value) && value.length > 0, 'At least one course is required.'],
    },
    totalHours: { type: Number, required: true, min: 1 },
    totalCost: { type: Number, required: true, min: 0 },
    currency: { type: String, enum: [EXTRA_HOURS_CURRENCY], default: EXTRA_HOURS_CURRENCY },
    standardAllowance: { type: Number, default: null },
    graduatingWithinYear: { type: Boolean, default: false },
    eligibilityChecks: { type: [eligibilityCheckSchema], default: [] },
    advisorNote: { type: String, trim: true, default: '' },

    coordinatorDecision: {
      type: String,
      enum: Object.values(COORDINATOR_DECISIONS),
      default: COORDINATOR_DECISIONS.PENDING,
    },
    coordinatorNote: { type: String, trim: true, default: '' },
    decidedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    decidedAt: { type: Date, default: null },

    status: {
      type: String,
      enum: Object.values(EXTRA_HOURS_STATUSES),
      default: EXTRA_HOURS_STATUSES.PENDING_APPROVAL,
    },
    withdrawnBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    withdrawnAt: { type: Date, default: null },
    settlementOption: { type: String, enum: [...SETTLEMENT_OPTIONS, null], default: null },
    settlementStatus: {
      type: String,
      enum: Object.values(SETTLEMENT_STATUSES),
      default: SETTLEMENT_STATUSES.UNSETTLED,
    },
  },
  { timestamps: true, collection: 'extrahoursrequests' },
);

extraHoursRequestSchema.index({ student: 1, coordinatorDecision: 1, decidedAt: -1 });

export default mongoose.models.ExtraHoursRequest || mongoose.model('ExtraHoursRequest', extraHoursRequestSchema);
