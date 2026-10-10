import mongoose from 'mongoose';

const studentSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    studentId: { type: String, required: true, unique: true, trim: true },
    major: { type: String, required: true, trim: true },
    faculty: { type: String, default: 'MET', trim: true },
    currentSemester: { type: Number, min: 1, max: 10 },
    gpa: { type: Number, min: 0, max: 4 },
    academicStanding: { type: String, default: 'Good Academic Standing' },
    advisor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    workflowStatus: { type: String, default: '' },
    advisingReason: { type: String, default: '' },
    workflowUpdatedAt: { type: Date },
    // Structure not yet confirmed; tighten this once you share one advisorHistory entry
    advisorHistory: { type: [mongoose.Schema.Types.Mixed], default: [] },
  },
  { timestamps: true }
);

export default mongoose.model('StudentProfile', studentProfileSchema);