import mongoose from 'mongoose';

const studentProfileSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
  studentId: { type: String, required: true, unique: true },
  studentType: { type: String, enum: ['normal-student', 'advising-student'], default: 'normal-student' },
  major: { type: String, default: 'CS' },
  currentSemester: { type: Number, default: 1 },
  academicStanding: { type: String, default: 'Good' },
  advisor: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  workflowState: { type: String, default: 'Schedule Assigned' },
  blockingStep: { type: String, default: 'None' },
  lastWorkflowUpdate: { type: Date, default: Date.now },
}, { timestamps: true });

export default mongoose.model('StudentProfile', studentProfileSchema);
