import mongoose from 'mongoose';
import { SLOT_CHANGE_NOTE_MAX_LENGTH, SLOT_CHANGE_STATUSES, SLOT_CHANGE_STATUS } from '../constants/slotChange.js';
import { SLOT_TYPES } from '../utils/scheduleSchemas.js';

const { ObjectId } = mongoose.Schema.Types;

// One assigned slot the student is currently holding (Req 40: identifies course,
// component type and current slot; the student cannot change it directly).
const currentSlotSchema = new mongoose.Schema(
  {
    type: { type: String, enum: SLOT_TYPES, required: true },
    groupNumber: { type: String, trim: true },
    day: { type: String, required: true },
    startTime: { type: String, required: true },
    endTime: { type: String, required: true },
    room: { type: String, trim: true },
    instructor: { type: String, trim: true },
  },
  { _id: false },
);

/**
 * SlotChangeRequest (Requirements 40-43)
 *
 * An Advising Student asks for a change to one assigned lecture/tutorial/lab slot of
 * their completed schedule while it is Ready for Student Review and before it is
 * processed (Req 40). The optional preference note may mention a preferred group or day.
 * Statuses are Pending, Approved, Rejected and Withdrawn (Req 41); the Advisor or
 * Coordinator response (filled by the decision feature) names any approved replacement
 * slot. Only a Pending request may be withdrawn (Req 42).
 */
const slotChangeRequestSchema = new mongoose.Schema(
  {
    student: { type: ObjectId, ref: 'User', required: true },
    studentProfile: { type: ObjectId, ref: 'StudentProfile', required: true },
    // The advisor-built draft schedule the request belongs to (Reqs 79-82 lifecycle).
    schedule: { type: ObjectId, ref: 'Schedule', required: true },
    term: { type: ObjectId, ref: 'AcademicTerm', required: true },
    courseCode: { type: String, required: true, trim: true, uppercase: true },
    courseName: { type: String, trim: true },
    componentType: { type: String, enum: SLOT_TYPES, required: true },
    currentSlot: { type: currentSlotSchema, required: true },
    preferenceNote: {
      type: String,
      trim: true,
      maxlength: SLOT_CHANGE_NOTE_MAX_LENGTH,
      default: null,
    },
    status: { type: String, enum: SLOT_CHANGE_STATUSES, default: SLOT_CHANGE_STATUS.PENDING },
    // Written by the Advisor/Coordinator decision flow (Req 48); displayed by Reqs 41/43.
    response: {
      note: { type: String, trim: true, default: null },
      approvedSlot: { type: currentSlotSchema, default: null },
      respondedBy: { type: ObjectId, ref: 'User', default: null },
      respondedAt: { type: Date, default: null },
    },
    withdrawnAt: { type: Date, default: null },
    responder: { type: ObjectId, ref: 'User' },
    responseNote: { type: String, trim: true },
    respondedAt: { type: Date },
    replacementSlotId: { type: ObjectId },
    replacementSlot: { type: mongoose.Schema.Types.Mixed },
  },
  { timestamps: true },
);

slotChangeRequestSchema.index({ student: 1, createdAt: -1 });
slotChangeRequestSchema.index({ studentProfile: 1, status: 1 });
slotChangeRequestSchema.index({ status: 1, createdAt: -1 });

export default mongoose.models.SlotChangeRequest ||
  mongoose.model('SlotChangeRequest', slotChangeRequestSchema);
