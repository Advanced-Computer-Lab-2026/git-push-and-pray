import mongoose from 'mongoose';
import { SWAP_REQUEST_STATUS, SWAP_REQUEST_STATUSES } from '../constants/swap.js';
import { scheduledCourseSchema, termSchema } from '../utils/scheduleSchemas.js';

const { ObjectId } = mongoose.Schema.Types;

/**
 * SwapRequest (Requirements 35-39)
 *
 * A whole-schedule swap opened by a Normal Student (Req 35). The requester's current
 * group number and complete schedule are auto-populated from their processed record and
 * are never edited by the student. Other eligible students see the request anonymously
 * (Req 36) and the first valid completion exchanges the two schedules atomically (Req 37).
 * A student may hold only one active (Open) request at a time.
 */
const swapRequestSchema = new mongoose.Schema(
  {
    requester: { type: ObjectId, ref: 'User', required: true },
    requesterProfile: { type: ObjectId, ref: 'StudentProfile', required: true },
    // Term of the processed schedule the request was created from (Req 36 requires both
    // students to be in the same term).
    term: { type: ObjectId, ref: 'AcademicTerm', required: true },
    termLabel: termSchema,
    // Requested destination group numbers (Req 35); each was eligible when the
    // request was submitted.
    desiredGroups: {
      type: [{ type: String, trim: true }],
      validate: {
        validator: (value) => Array.isArray(value) && value.length > 0,
        message: 'Select at least one desired group number.',
      },
    },
    // Auto-populated, read-only snapshot of the requester's processed record (Req 35).
    currentGroupNumber: { type: String, required: true, trim: true },
    currentCourses: { type: [scheduledCourseSchema], default: [] },
    // Normalized, sorted course-code set used for the exact subject match (Reqs 34/36).
    courseCodes: { type: [String], default: [] },
    status: { type: String, enum: SWAP_REQUEST_STATUSES, default: SWAP_REQUEST_STATUS.OPEN },
    completedBy: { type: ObjectId, ref: 'User', default: null },
    completedByProfile: { type: ObjectId, ref: 'StudentProfile', default: null },
    // Group the completer moved out of (one of desiredGroups); the requester receives it.
    completedFromGroup: { type: String, default: null },
    completedAt: { type: Date, default: null },
    withdrawnAt: { type: Date, default: null },
    expiredAt: { type: Date, default: null },
  },
  { timestamps: true },
);

// One active swap request per student at any time (Req 35).
swapRequestSchema.index(
  { requester: 1 },
  { unique: true, partialFilterExpression: { status: SWAP_REQUEST_STATUS.OPEN } },
);
swapRequestSchema.index({ status: 1, term: 1 });
swapRequestSchema.index({ requester: 1, createdAt: -1 });

export default mongoose.models.SwapRequest ||
  mongoose.model('SwapRequest', swapRequestSchema);
