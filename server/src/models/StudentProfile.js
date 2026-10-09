import mongoose from 'mongoose';

const studentProfileSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    studentId: { type: String, required: true, unique: true },
    studentType: String,
    major: String,
    currentSemester: Number,
    academicStanding: String,
    advisor: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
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
  { timestamps: true },
);

export default mongoose.model('StudentProfile', studentProfileSchema);
