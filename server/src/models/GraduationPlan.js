import mongoose from 'mongoose';
import { DRAFT, PLAN_SEASONS, PLAN_STATUSES } from '../constants/graduation.js';

/**
 * GraduationPlan (Reqs 103-111): an Advisor's plan assigning every remaining
 * course of an advising student to the next Winter/Spring/Summer terms.
 * - Draft: private to the creating Advisor (Req 106); editable (Req 104) and
 *   deletable (Req 105) only while Draft.
 * - Submitted: read-only, awaiting the Coordinator's decision (Req 107).
 * - Accepted/Rejected: the Req 113 decision (out of this module's scope but
 *   the statuses live here so Req 110/111 can already display them).
 */
const planTermSchema = new mongoose.Schema(
  {
    season: { type: String, enum: PLAN_SEASONS, required: true },
    academicYear: { type: String, required: true, trim: true },
  },
  { _id: false },
);

const planAssignmentSchema = new mongoose.Schema(
  {
    course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
    season: { type: String, enum: PLAN_SEASONS, required: true },
    academicYear: { type: String, required: true, trim: true },
  },
  { _id: false },
);

const graduationPlanSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'StudentProfile', required: true },
    advisor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    status: { type: String, enum: PLAN_STATUSES, default: DRAFT },
    terms: [planTermSchema],
    assignments: [planAssignmentSchema],
    // Set when an approved exit exam replaces the single failed unassigned
    // course at submission time (Reqs 103/107).
    exitExamOverride: {
      request: { type: mongoose.Schema.Types.ObjectId, ref: 'ExitExamRequest', default: null },
      course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', default: null },
    },
    submittedAt: { type: Date, default: null },
    // Req 113 (future): Coordinator decision fields.
    responseNote: { type: String, trim: true, default: '' },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    reviewedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

graduationPlanSchema.index({ advisor: 1, status: 1, updatedAt: -1 });
graduationPlanSchema.index({ student: 1, status: 1 });

export default mongoose.models.GraduationPlan ||
  mongoose.model('GraduationPlan', graduationPlanSchema);
