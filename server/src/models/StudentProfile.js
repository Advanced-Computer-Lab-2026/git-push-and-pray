import mongoose from 'mongoose';
const studentProfileSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    studentId: { type: String, required: true, unique: true },
    studentType: String,
    major: String,
    faculty: String,
    currentSemester: Number,
    gpa: Number,
    academicStanding: String,
    advisor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    advisorHistory: [
      {
        advisor: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        assignedAt: { type: Date },
        unassignedAt: { type: Date, default: Date.now },
        reason: { type: String, default: 'advisor_removed' },
      },
    ],
  },
  { timestamps: true, strict: false }
);
export default mongoose.model('StudentProfile', studentProfileSchema);
