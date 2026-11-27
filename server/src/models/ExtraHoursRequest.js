import mongoose from 'mongoose';
import {
  COORDINATOR_DECISIONS,
  EXTRA_HOURS_CURRENCY,
  EXTRA_HOURS_STATUSES,
  REQ83_COORDINATOR_DECISIONS,
  REQ83_SETTLEMENT_OPTIONS,
  REQ83_SETTLEMENT_STATUSES,
  SETTLEMENT_OPTIONS,
  SETTLEMENT_STATUSES,
} from '../constants/extraHours.js';

/**
 * ExtraHoursRequest (Reqs 83-97): an Advisor asks for extra credit hours for an Advising Student,
 * the Coordinator approves/rejects it, and the student settles the approved amount.
 *
 * Stored in `extrahoursrequests`, the collection the schedule workflow (Req 81) checks.
 */
const requestedCourseSchema = new mongoose.Schema(
  {
    course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', default: null },
    code: { type: String, trim: true },
    courseCode: { type: String, trim: true },
    name: { type: String, trim: true },
    courseTitle: { type: String, trim: true },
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

const eligibilitySnapshotSchema = new mongoose.Schema(
  {
    gpa: { type: Number, default: null },
    academicStanding: { type: String, default: 'Good Standing' },
    isProbation: { type: Boolean, default: false },
    currentSemester: { type: Number, default: null },
    standardAllowance: { type: Number, required: true },
    isGraduatingWithinOneYear: { type: Boolean, default: false },
    maxAllowedExtraHours: { type: Number, required: true },
    resultingTotalHours: { type: Number, required: true },
  },
  { _id: false },
);

const reversalHistoryItemSchema = new mongoose.Schema(
  {
    action: {
      type: String,
      enum: ['refund_paid_charge', 'cancel_deferred_charge'],
      required: true,
    },
    reference: { type: String, required: true, trim: true },
    amount: { type: Number, required: true, min: 0 },
    currency: { type: String, default: EXTRA_HOURS_CURRENCY },
    walletCredited: { type: Boolean, required: true },
    resultingWalletBalance: { type: Number, default: null },
    revokedHours: { type: Number, required: true, min: 0 },
    revokedCourses: { type: [String], default: [] },
    reason: { type: String, trim: true, default: '' },
    reversedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    reversedByRole: { type: String, trim: true, default: '' },
    reversedAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

const reversalRequestSchema = new mongoose.Schema(
  {
    status: { type: String, enum: ['Pending', 'Completed'], required: true },
    reason: { type: String, required: true, trim: true, maxlength: 500 },
    submittedAt: { type: Date, required: true },
    completedAt: { type: Date, default: null },
  },
  { _id: false },
);

const extraHoursRequestSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    studentProfile: { type: mongoose.Schema.Types.ObjectId, ref: 'StudentProfile', required: true },
    studentId: { type: String, trim: true },
    advisor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    requestingAdvisor: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    term: { type: mongoose.Schema.Types.ObjectId, ref: 'AcademicTerm', default: null },
    courses: {
      type: [requestedCourseSchema],
      default: [],
    },
    requestedCourses: {
      type: [requestedCourseSchema],
      default: [],
    },
    totalHours: { type: Number, required: true, min: 1 },
    totalRequestedHours: { type: Number, min: 1 },
    totalCost: { type: Number, required: true, min: 0 },
    currency: { type: String, enum: [EXTRA_HOURS_CURRENCY], default: EXTRA_HOURS_CURRENCY },
    standardAllowance: { type: Number, default: 34 },
    graduatingWithinYear: { type: Boolean, default: false },
    isGraduatingWithinOneYear: { type: Boolean, default: false },
    eligibilityChecks: { type: [eligibilityCheckSchema], default: [] },
    eligibilitySnapshot: { type: eligibilitySnapshotSchema, default: null },
    advisorNote: { type: String, trim: true, default: '' },

    coordinatorDecision: {
      type: String,
      enum: [
        ...Object.values(COORDINATOR_DECISIONS),
        ...Object.values(REQ83_COORDINATOR_DECISIONS),
      ],
      default: REQ83_COORDINATOR_DECISIONS.PENDING,
    },
    coordinatorNote: { type: String, trim: true, default: '' },
    responseNote: { type: String, trim: true, default: null },
    decidedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    decidedAt: { type: Date, default: null },

    status: {
      type: String,
      default: EXTRA_HOURS_STATUSES.PENDING_APPROVAL,
    },
    withdrawnBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    withdrawnAt: { type: Date, default: null },
    settlementOption: {
      type: String,
      enum: [...SETTLEMENT_OPTIONS, ...Object.values(REQ83_SETTLEMENT_OPTIONS), null],
      default: REQ83_SETTLEMENT_OPTIONS.NONE,
    },
    settlementStatus: {
      type: String,
      enum: [...Object.values(SETTLEMENT_STATUSES), ...Object.values(REQ83_SETTLEMENT_STATUSES)],
      default: REQ83_SETTLEMENT_STATUSES.NOT_APPLICABLE,
    },
    reversalRequest: { type: reversalRequestSchema, default: null },
    reversalHistory: { type: [reversalHistoryItemSchema], default: [] },
    submissionDate: { type: Date, default: Date.now },
  },
  { timestamps: true, collection: 'extrahoursrequests' },
);

extraHoursRequestSchema.pre('validate', function (next) {
  if (this.requestingAdvisor && !this.advisor) this.advisor = this.requestingAdvisor;
  if (this.advisor && !this.requestingAdvisor) this.requestingAdvisor = this.advisor;

  if (this.totalRequestedHours !== undefined && this.totalHours === undefined) {
    this.totalHours = this.totalRequestedHours;
  }
  if (this.totalHours !== undefined && this.totalRequestedHours === undefined) {
    this.totalRequestedHours = this.totalHours;
  }

  if (this.isGraduatingWithinOneYear !== undefined && this.graduatingWithinYear === undefined) {
    this.graduatingWithinYear = this.isGraduatingWithinOneYear;
  }
  if (this.graduatingWithinYear !== undefined && this.isGraduatingWithinOneYear === undefined) {
    this.isGraduatingWithinOneYear = this.graduatingWithinYear;
  }

  if (Array.isArray(this.requestedCourses) && this.requestedCourses.length > 0 && (!this.courses || this.courses.length === 0)) {
    this.courses = this.requestedCourses;
  } else if (Array.isArray(this.courses) && this.courses.length > 0 && (!this.requestedCourses || this.requestedCourses.length === 0)) {
    this.requestedCourses = this.courses;
  }

  const syncCourseItems = (arr) => {
    if (!Array.isArray(arr)) return;
    for (const item of arr) {
      if (!item.code && item.courseCode) item.code = item.courseCode;
      if (!item.courseCode && item.code) item.courseCode = item.code;
      if (!item.name && item.courseTitle) item.name = item.courseTitle;
      if (!item.courseTitle && item.name) item.courseTitle = item.name;
    }
  };
  syncCourseItems(this.courses);
  syncCourseItems(this.requestedCourses);

  if (!this.submissionDate) {
    this.submissionDate = this.createdAt || new Date();
  }

  if (this.responseNote && !this.coordinatorNote) {
    this.coordinatorNote = this.responseNote;
  } else if (this.coordinatorNote && !this.responseNote) {
    this.responseNote = this.coordinatorNote;
  }

  next();
});

extraHoursRequestSchema.index({ student: 1, coordinatorDecision: 1, decidedAt: -1 });

export default mongoose.models.ExtraHoursRequest || mongoose.model('ExtraHoursRequest', extraHoursRequestSchema);
