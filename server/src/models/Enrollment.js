import mongoose from 'mongoose';

const enrollmentSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
    term: { type: mongoose.Schema.Types.ObjectId, ref: 'AcademicTerm', required: true },
    groupNumber: { type: Number, required: true },
    status: { type: String, enum: ['registered', 'completed', 'dropped'], default: 'registered' },
    grade: { type: String, default: '' },
  },
  { timestamps: true }
);

export default mongoose.model('Enrollment', enrollmentSchema);