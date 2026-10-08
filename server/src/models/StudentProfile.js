import mongoose from 'mongoose';
const studentProfileSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
  studentId: { type: String, required: true, unique: true },
  studentType: String,
  major: String,
  faculty: String,
  currentSemester: Number,
  gpa: Number,
  academicStanding: String,
  advisor: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  workflowStatus: { type: String, default: 'Not Started' },
  blockingStep: String,
  workflowUpdatedAt: { type: Date, default: Date.now },
  advisingReason: String
}, { timestamps: true });
export default mongoose.model('StudentProfile', studentProfileSchema);
