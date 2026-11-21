import mongoose from 'mongoose';
import { EXIT_EXAM_STATUSES } from '../constants/graduation.js';

/**
 * ExitExamRequest (Reqs 108-109, 115): an Advisor's request to let an advising
 * student sit an exit exam instead of repeating the single remaining failed
 * course that cannot be placed in the next Winter/Spring/Summer term.
 * Reviewed (Approved/Rejected) with a responseNote by a Coordinator.
 */
const exitExamRequestSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'StudentProfile', required: true },
    course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
    advisor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    reason: { type: String, required: true, trim: true, maxlength: 1000 },
    status: { type: String, enum: EXIT_EXAM_STATUSES, default: 'Pending', required: true },
    responseNote: { type: String, trim: true, default: '', maxlength: 1000 },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    reviewedAt: { type: Date, default: null },
    submittedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

exitExamRequestSchema.index({ student: 1, createdAt: -1 });
// At most one Pending request per student and course, even concurrently (Req 108).
exitExamRequestSchema.index(
  { student: 1, course: 1 },
  { unique: true, partialFilterExpression: { status: 'Pending' } },
);

export default mongoose.models.ExitExamRequest ||
  mongoose.model('ExitExamRequest', exitExamRequestSchema);
