import mongoose from 'mongoose';
import { WORKFLOW_ACTIONS } from '../constants/workflow.js';

/**
 * WorkflowAction (Requirement 6)
 *
 * One completed scheduling-workflow action for a student (e.g. a draft marked ready for review,
 * a standard schedule group assigned, a swap request opened). A student's workflow status and
 * blocking step are calculated from these actions; they are never edited by hand.
 */
const workflowActionSchema = new mongoose.Schema(
  {
    studentProfile: { type: mongoose.Schema.Types.ObjectId, ref: 'StudentProfile', required: true },
    term: { type: mongoose.Schema.Types.ObjectId, ref: 'AcademicTerm', default: null },
    action: { type: String, enum: Object.keys(WORKFLOW_ACTIONS), required: true },
    actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    // 'system' = recorded by the app, 'migration' = rebuilt from a status stored before Req 6
    source: { type: String, enum: ['system', 'migration'], default: 'system' },
    occurredAt: { type: Date, default: Date.now },
  },
  { timestamps: true },
);

workflowActionSchema.index({ studentProfile: 1, occurredAt: 1 });
workflowActionSchema.index({ action: 1, occurredAt: -1 });
workflowActionSchema.index({ actor: 1, occurredAt: -1 });

export default mongoose.models.WorkflowAction || mongoose.model('WorkflowAction', workflowActionSchema);
