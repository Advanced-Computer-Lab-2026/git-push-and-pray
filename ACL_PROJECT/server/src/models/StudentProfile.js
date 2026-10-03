import mongoose from 'mongoose';
const studentProfileSchema = new mongoose.Schema({ user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true }, studentId: { type: String, required: true, unique: true }, studentType: String, major: String, currentSemester: Number, academicStanding: String, advisor: { type: mongoose.Schema.Types.ObjectId, ref: 'User' } }, { timestamps: true });
export default mongoose.model('StudentProfile', studentProfileSchema);
