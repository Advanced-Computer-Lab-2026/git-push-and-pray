import mongoose from 'mongoose';

const advisorHistorySchema = new mongoose.Schema(
  {
    advisor: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    assignedAt: Date,
    unassignedAt: { type: Date, default: Date.now },
    reason: { type: String, default: 'advisor_removed' },
  },
);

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
  'createdAt',
  'updatedAt',
];

const studentProfileSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    studentId: { type: String, required: true, unique: true },
    studentType: String,
    faculty: String,
    major: String,
    currentSemester: Number,
    gpa: Number,
    academicStanding: String,
    advisor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    advisorHistory: [advisorHistorySchema],
    workflowStatus: {
      type: String,
      enum: [
        'Schedule Assigned',
        'Swap Request Open',
        'Swap Completed',
        'Swap Withdrawn',
        'Swap Expired',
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
      ],
    },
    blockingStep: { type: String, trim: true },
    workflowUpdatedAt: Date,
  },
  { timestamps: true, strict: false },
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
  { timestamps: true },
);

const StudentProfile =
  mongoose.models.StudentProfile || mongoose.model('StudentProfile', studentProfileSchema);
export const StudentSearchProfile =
  mongoose.models.StudentSearchProfile ||
  mongoose.model('StudentSearchProfile', studentSearchProfileSchema, 'studentsearchprofiles');

export async function syncStudentSearchProfiles(profiles) {
  if (profiles.length === 0) return;

  const operations = profiles.map((profile) => {
    const values = Object.fromEntries(
      searchableFields
        .filter((field) => profile[field] !== undefined)
        .map((field) => [field, profile[field]]),
    );
    const unset = Object.fromEntries(
      searchableFields
        .filter((field) => field !== 'user' && profile[field] === undefined)
        .map((field) => [field, '']),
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
  await syncStudentSearchProfiles(profiles);
}

export default StudentProfile;
