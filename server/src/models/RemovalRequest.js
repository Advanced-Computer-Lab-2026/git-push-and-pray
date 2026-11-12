import mongoose from 'mongoose';
import { MAKEUP_TYPES, REMOVAL_CATEGORIES, REMOVAL_STATUSES } from '../constants/removalRequest.js';

/**
 * RemovalRequest (Reqs 64-69): an Advisor's request to remove a mandatory course for a student,
 * reviewed (Approved/Rejected) with a responseNote by a Coordinator.
 */
const removalRequestSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'StudentProfile', required: true },
    course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
    advisor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    category: { type: String, enum: Object.values(REMOVAL_CATEGORIES), required: true },
    makeupType: { type: String, enum: MAKEUP_TYPES }, // only for the makeup category
    reason: { type: String, required: true, trim: true },
    status: { type: String, enum: REMOVAL_STATUSES, default: 'Pending' },
    responseNote: { type: String, trim: true, default: '' },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    reviewedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

// At most one Pending request per student and course, even for simultaneous submissions.
removalRequestSchema.index(
  { student: 1, course: 1 },
  { unique: true, partialFilterExpression: { status: 'Pending' } },
);

export default mongoose.models.RemovalRequest || mongoose.model('RemovalRequest', removalRequestSchema);
