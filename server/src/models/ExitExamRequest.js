import mongoose from 'mongoose';
import { EXIT_EXAM_REQUEST_STATUSES } from '../constants/exitExamRequest.js';

const exitExamRequestSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'StudentProfile', required: true },
    course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
    advisor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    reason: { type: String, required: true, trim: true, maxlength: 1000 },
    status: { type: String, enum: EXIT_EXAM_REQUEST_STATUSES, default: 'Pending', required: true },
    responseNote: { type: String, trim: true, default: '', maxlength: 1000 },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    reviewedAt: { type: Date, default: null },
    submittedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

exitExamRequestSchema.index({ student: 1, createdAt: -1 });

export default mongoose.models.ExitExamRequest ||
  mongoose.model('ExitExamRequest', exitExamRequestSchema);
