import mongoose from 'mongoose';

/**
 * Peer Tutor Program models. Every field used in a query filter or sort has an index.
 * Model names are prefixed where a generic name could collide with other features.
 */
const { ObjectId, Mixed } = mongoose.Schema.Types;
const model = (name, schema) => mongoose.models[name] || mongoose.model(name, schema);

export const TUTOR_PROFILE_STATUSES = ['pending', 'approved', 'rejected'];
export const PAIRING_STATUSES = ['pending', 'approved', 'rejected', 'completed'];
export const ACTIVE_PAIRING_STATUSES = ['pending', 'approved'];
export const REWARD_TYPES = ['wallet', 'extraHoursVoucher'];
export const ASSISTANT_ROLES = ['grader', 'lab-assistant'];

// Admin policy (one document, key 'default'). GPA and course grade use the GUC scale
// (0.7 best, 5.0 fail), so a student qualifies when their value is AT OR BELOW the threshold.
const policySchema = new mongoose.Schema(
  {
    key: { type: String, default: 'default', unique: true },
    minGPA: { type: Number, min: 0.7, max: 5, default: 2.0 },
    minCourseGrade: { type: Number, min: 0.7, max: 5, default: 1.7 },
    hourlyReward: { type: Number, min: 0, default: 100 },
    improvementBonus: { type: Number, min: 0, default: 200 },
    weeklyHoursCap: { type: Number, min: 0, default: 4 },
    termBudget: { type: Number, min: 0, default: 20000 },
    termLabel: { type: String, trim: true, default: 'current' },
  },
  { timestamps: true, collection: 'peertutorpolicies' },
);
export const TutorPolicy = model('TutorPolicy', policySchema);

const tutorProfileSchema = new mongoose.Schema(
  {
    student: { type: ObjectId, ref: 'User', required: true },
    course: { type: ObjectId, ref: 'Course', required: true },
    status: { type: String, enum: TUTOR_PROFILE_STATUSES, default: 'pending' },
    rating: { type: Number, min: 0, max: 5, default: null },
    eligibility: { gpa: Number, courseGradePoint: Number },
    decidedBy: { type: ObjectId, ref: 'User', default: null },
  },
  { timestamps: true },
);
tutorProfileSchema.index({ student: 1, course: 1 }, { unique: true });
tutorProfileSchema.index({ status: 1, course: 1, createdAt: -1 });
export const TutorProfile = model('TutorProfile', tutorProfileSchema);

// Graders and lab assistants of a course may not tutor students in it.
const courseAssistantSchema = new mongoose.Schema(
  {
    student: { type: ObjectId, ref: 'User', required: true },
    course: { type: ObjectId, ref: 'Course', required: true },
    role: { type: String, enum: ASSISTANT_ROLES, required: true },
  },
  { timestamps: true },
);
courseAssistantSchema.index({ student: 1, course: 1 }, { unique: true });
export const CourseAssistant = model('CourseAssistant', courseAssistantSchema);

const pairingSchema = new mongoose.Schema(
  {
    tutor: { type: ObjectId, ref: 'User', required: true },
    tutee: { type: ObjectId, ref: 'User', required: true },
    course: { type: ObjectId, ref: 'Course', required: true },
    advisor: { type: ObjectId, ref: 'User', default: null },
    status: { type: String, enum: PAIRING_STATUSES, default: 'pending' },
    rewardType: { type: String, enum: REWARD_TYPES, default: 'wallet' },
    bonusPaid: { type: Boolean, default: false },
  },
  { timestamps: true },
);
// Duplicate guard: one open pairing per tutor/tutee/course.
pairingSchema.index(
  { tutor: 1, tutee: 1, course: 1 },
  { unique: true, partialFilterExpression: { status: { $in: ACTIVE_PAIRING_STATUSES } } },
);
pairingSchema.index({ tutor: 1, status: 1, createdAt: -1 });
pairingSchema.index({ tutee: 1, status: 1, createdAt: -1 });
pairingSchema.index({ status: 1, createdAt: -1 });
pairingSchema.index({ course: 1, status: 1 });
export const Pairing = model('Pairing', pairingSchema);

const sessionSchema = new mongoose.Schema(
  {
    pairing: { type: ObjectId, ref: 'Pairing', required: true },
    start: { type: Date, required: true },
    end: { type: Date, required: true },
    tutorConfirmed: { type: Boolean, default: false },
    tuteeConfirmed: { type: Boolean, default: false },
    rating: { type: Number, min: 1, max: 5, default: null },
    paidHours: { type: Number, min: 0, default: 0 },
    rewarded: { type: Boolean, default: false },
  },
  { timestamps: true },
);
sessionSchema.index({ pairing: 1, start: -1 });
export const TutorSession = model('TutorSession', sessionSchema);

const materialSchema = new mongoose.Schema(
  {
    course: { type: ObjectId, ref: 'Course', required: true },
    advisor: { type: ObjectId, ref: 'User', required: true },
    title: { type: String, trim: true, maxlength: 160, required: true },
    text: { type: String, required: true, maxlength: 60000 },
    topics: { type: [String], default: [] },
    hash: { type: String, required: true },
  },
  { timestamps: true },
);
materialSchema.index({ course: 1, createdAt: -1 });
materialSchema.index({ hash: 1 });
export const Material = model('Material', materialSchema);

const questionSchema = new mongoose.Schema(
  {
    q: { type: String, required: true, trim: true },
    options: { type: [String], required: true },
    answer: { type: Number, required: true, min: 0 },
    topic: { type: String, required: true, trim: true },
  },
  { _id: false },
);

// The test document is also the async generation job: its _id is the job id.
const practiceTestSchema = new mongoose.Schema(
  {
    material: { type: ObjectId, ref: 'Material', required: true },
    course: { type: ObjectId, ref: 'Course', required: true },
    materialHash: { type: String, required: true },
    status: { type: String, enum: ['generating', 'draft', 'approved', 'failed'], default: 'generating' },
    source: { type: String, enum: ['llm', 'fixture', 'cache', 'manual'], default: null },
    questions: { type: [questionSchema], default: [] },
    error: { type: String, default: null },
    notes: { type: [String], default: [] }, // what the advisor should check before approving
  },
  { timestamps: true },
);
practiceTestSchema.index({ materialHash: 1 });
practiceTestSchema.index({ course: 1, status: 1, createdAt: -1 });
practiceTestSchema.index({ material: 1 });
export const PracticeTest = model('PracticeTest', practiceTestSchema);

const attemptSchema = new mongoose.Schema(
  {
    test: { type: ObjectId, ref: 'PracticeTest', required: true },
    student: { type: ObjectId, ref: 'User', required: true },
    pairing: { type: ObjectId, ref: 'Pairing', default: null },
    kind: { type: String, enum: ['pre', 'post'], required: true },
    answers: { type: [Number], default: [] },
    score: { type: Number, min: 0, max: 100, required: true },
    topicScores: { type: Mixed, default: {} },
  },
  { timestamps: true },
);
attemptSchema.index({ student: 1, test: 1, kind: 1 }, { unique: true });
attemptSchema.index({ pairing: 1, kind: 1 });
export const Attempt = model('Attempt', attemptSchema);

const reportSchema = new mongoose.Schema(
  {
    attempt: { type: ObjectId, ref: 'Attempt', required: true },
    student: { type: ObjectId, ref: 'User', required: true },
    weakTopics: { type: [String], default: [] },
    summary: { type: String, default: '' },
    status: { type: String, enum: ['generating', 'ready'], default: 'generating' },
    source: { type: String, enum: ['llm', 'fixture', 'rules'], default: null },
  },
  { timestamps: true },
);
reportSchema.index({ attempt: 1 }, { unique: true });
reportSchema.index({ student: 1, createdAt: -1 });
export const AnalysisReport = model('AnalysisReport', reportSchema);

const rewardSchema = new mongoose.Schema(
  {
    pairing: { type: ObjectId, ref: 'Pairing', required: true },
    tutor: { type: ObjectId, ref: 'User', required: true },
    session: { type: ObjectId, ref: 'TutorSession', default: null },
    kind: { type: String, enum: ['hourly', 'improvementBonus'], required: true },
    type: { type: String, enum: REWARD_TYPES, required: true },
    hours: { type: Number, min: 0, default: 0 },
    amount: { type: Number, min: 0, required: true },
    status: { type: String, enum: ['paid', 'issued', 'rejected'], required: true },
    term: { type: String, required: true },
    reason: { type: String, default: null },
  },
  { timestamps: true },
);
rewardSchema.index({ term: 1, status: 1 });
rewardSchema.index({ pairing: 1, createdAt: -1 });
rewardSchema.index({ tutor: 1, createdAt: -1 });
export const TutorReward = model('TutorReward', rewardSchema);

const messageSchema = new mongoose.Schema(
  {
    pairing: { type: ObjectId, ref: 'Pairing', required: true },
    sender: { type: ObjectId, ref: 'User', required: true },
    text: { type: String, required: true, trim: true, maxlength: 2000 },
  },
  { timestamps: true },
);
messageSchema.index({ pairing: 1, createdAt: -1 });
export const TutorMessage = model('TutorMessage', messageSchema);
