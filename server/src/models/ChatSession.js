import mongoose from 'mongoose';

/**
 * Feature 2: one "Ask the Advisor" conversation. Holds a short message history and the
 * GPA planner state (target and accumulated grade caps) so caps survive between turns.
 * Sessions expire automatically 24 hours after the last message.
 */
export const CHAT_HISTORY_LIMIT = 20;
export const CHAT_SESSION_TTL_MS = 24 * 60 * 60 * 1000;

const chatMessageSchema = new mongoose.Schema(
  {
    role: { type: String, enum: ['user', 'assistant'], required: true },
    content: { type: String, required: true, maxlength: 4000 },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

const plannerConstraintSchema = new mongoose.Schema(
  {
    courseCode: { type: String, required: true, trim: true },
    bestPossibleGrade: { type: mongoose.Schema.Types.Mixed, required: true },
  },
  { _id: false },
);

const chatSessionSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    messages: { type: [chatMessageSchema], default: [] },
    plannerState: {
      targetGpa: { type: Number, default: null },
      numTerms: { type: Number, default: null },
      constraints: { type: [plannerConstraintSchema], default: [] },
      lastPlan: { type: mongoose.Schema.Types.Mixed, default: null },
      // Set while the advisor waits for a target GPA: the horizon the student already gave.
      pendingPlan: { type: mongoose.Schema.Types.Mixed, default: null },
    },
    expiresAt: { type: Date, default: () => new Date(Date.now() + CHAT_SESSION_TTL_MS) },
  },
  { timestamps: true },
);

chatSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const ChatSession = mongoose.models.ChatSession || mongoose.model('ChatSession', chatSessionSchema);

export default ChatSession;
