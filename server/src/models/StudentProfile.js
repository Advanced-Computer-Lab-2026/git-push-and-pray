import mongoose from 'mongoose';
import { ADVISING_STUDENT_STATUSES, NORMAL_STUDENT_STATUSES } from '../constants/workflow.js';

/**
 * Sub-schema tracking the history of advisor assignments for a student.
 */
const advisorHistorySchema = new mongoose.Schema(
  {
    advisor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    assignedAt: {
      type: Date,
      default: Date.now,
    },
    removedAt: {
      type: Date,
      default: null,
    },
    // Why the assignment ended: 'reassigned' or 'advisor_removed'
    reason: {
      type: String,
      trim: true,
    },
  },
  { _id: false }
);

const probationSemesterSchema = new mongoose.Schema(
  {
    term: { type: mongoose.Schema.Types.ObjectId, ref: 'AcademicTerm', required: true },
    termEnd: { type: Date, required: true },
    gpa: { type: Number, required: true },
    onProbation: { type: Boolean, required: true },
    evaluatedAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

/**
 * Ends the open history entry of an advisor on a profile document (Reqs 12, 14).
 * Profiles created before history was recorded get a closed entry with an unknown start.
 */
export function closeAdvisorHistory(profile, advisorId, at, reason) {
  if (!Array.isArray(profile.advisorHistory)) profile.advisorHistory = [];
  const open = [...profile.advisorHistory]
    .reverse()
    .find((entry) => String(entry.advisor) === String(advisorId) && !entry.removedAt);
  if (open) {
    open.removedAt = at;
    open.reason = reason;
  } else {
    profile.advisorHistory.push({ advisor: advisorId, assignedAt: null, removedAt: at, reason });
  }
}

/**
 * StudentProfile Model
 *
 * Educational note:
 * - 'user' is marked unique to enforce a strict 1-to-1 relationship with the User collection.
 * - Captures GUC academic-specific attributes (Student ID, Major, Academic Standing, Assigned Advisor,
 *   and Schedule Status) required for Normal and Advising Students in Requirement 4.
 */
const studentProfileSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
    },
    studentId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      // GUC student identification format, e.g. "55-12345"
    },
    studentType: {
      type: String,
      default: 'Normal',
      // Determines whether student is on standard track or specialized academic advising
    },
    major: {
      type: String,
      required: true,
      trim: true,
    },
    faculty: {
      type: String,
      trim: true,
    },
    advisingReason: {
      type: String,
      trim: true,
    },
    pendingRequestTypes: {
      type: [String],
      default: [],
    },
    approvedMandatoryCourseRemovals: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Course' }],
      default: [],
    },
    currentSemester: {
      type: Number,
      required: true,
      min: 1,
      max: 10,
    },
    gpa: {
      type: Number,
      default: null,
    },
    academicStanding: {
      type: String,
      default: 'Good Standing',
      // Tracks academic warnings or probation status critical for advising workflows
    },
    probationSemesterHistory: {
      type: [probationSemesterSchema],
      default: [],
    },
    consecutiveProbationSemesters: {
      type: Number,
      default: 0,
      min: 0,
    },
    probationWarningStreakStartTerm: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AcademicTerm',
      default: null,
    },
    probationWarningSentAt: {
      type: Date,
      default: null,
    },
    advisor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      // Reference to the assigned faculty advisor (when applicable)
    },
    advisorHistory: [advisorHistorySchema],
    // Mirrors the calculated workflow status (Req 6); legacy values are kept for old records.
    scheduleStatus: {
      type: String,
      enum: [
        ...new Set([
          ...NORMAL_STUDENT_STATUSES,
          ...ADVISING_STUDENT_STATUSES,
          'Pending Advisor Review',
          'Approved',
          'Registered',
        ]),
      ],
      default: 'Not Started',
    },
    // Calculated from WorkflowAction records by workflowStatusService (Req 6). Never set by hand.
    workflowStatus: {
      type: String,
      enum: [...NORMAL_STUDENT_STATUSES, ...ADVISING_STUDENT_STATUSES, null],
    },
    blockingStep: {
      type: String,
      trim: true,
    },
    workflowUpdatedAt: Date,
  },
  { timestamps: true, strict: false }
);

const studentSearchProfileSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    studentId: { type: String, required: true, unique: true },
    studentType: String,
    major: String,
    currentSemester: Number,
    academicStanding: String,
    advisor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    workflowStatus: String,
    blockingStep: String,
    workflowUpdatedAt: Date,
  },
  { timestamps: true }
);

const normalWorkflowStatuses = new Set([
  'Schedule Assigned',
  'Swap Request Open',
  'Swap Completed',
  'Swap Withdrawn',
  'Swap Expired',
]);
const advisingWorkflowStatuses = new Set([
  'Not Started',
  'Draft',
  'Ready for Student Review',
  'Change Request Pending',
  'Pending Approval',
  'Awaiting Payment Choice',
  'Deferred to Next Installment',
  'Ready to Process',
  'Processed',
  'Reopened',
]);

studentProfileSchema.path('workflowStatus').validate(function validateWorkflowStatus(value) {
  if (!value) return true;
  const studentType = String(this.studentType || '').trim().toLowerCase();
  const isAdvisingStudent = studentType.includes('advising');
  return (isAdvisingStudent ? advisingWorkflowStatuses : normalWorkflowStatuses).has(value);
}, 'Workflow status is not valid for this student type.');

const StudentProfile =
  mongoose.models.StudentProfile || mongoose.model('StudentProfile', studentProfileSchema);

export const StudentSearchProfile =
  mongoose.models.StudentSearchProfile ||
  mongoose.model('StudentSearchProfile', studentSearchProfileSchema, 'studentsearchprofiles');

// Fields mirrored to the lightweight search collection
const searchableFields = [
  'user',
  'studentId',
  'studentType',
  'major',
  'currentSemester',
  'academicStanding',
  'advisor',
  'workflowStatus',
  'blockingStep',
  'workflowUpdatedAt',
];

export async function syncStudentSearchProfiles(profiles) {
  if (!profiles || profiles.length === 0) return;

  const operations = profiles.map((profile) => {
    const values = Object.fromEntries(
      searchableFields
        .filter((field) => profile[field] !== undefined)
        .map((field) => [field, profile[field]])
    );
    const unset = Object.fromEntries(
      searchableFields
        .filter((field) => field !== 'user' && profile[field] === undefined)
        .map((field) => [field, ''])
    );

    return {
      updateOne: {
        filter: { _id: profile._id },
        update: {
          $set: values,
          ...(Object.keys(unset).length > 0 ? { $unset: unset } : {}),
        },
        upsert: true,
      },
    };
  });

  await StudentSearchProfile.bulkWrite(operations, { timestamps: false });
}

export async function syncAllStudentSearchProfiles() {
  const profiles = await StudentProfile.find({})
    .select(searchableFields.join(' '))
    .lean();
  const profileIds = profiles.map(({ _id }) => _id);
  await StudentSearchProfile.deleteMany({ _id: { $nin: profileIds } });
  await syncStudentSearchProfiles(profiles);
}

export default StudentProfile;
