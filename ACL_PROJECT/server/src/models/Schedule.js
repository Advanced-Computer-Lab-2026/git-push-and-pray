import mongoose from 'mongoose';
const scheduleSchema = new mongoose.Schema({ student: { type: mongoose.Schema.Types.ObjectId, ref: 'StudentProfile', required: true }, term: { type: mongoose.Schema.Types.ObjectId, ref: 'AcademicTerm', required: true }, status: { type: String, default: 'draft' }, entries: [{ courseOffering: { type: mongoose.Schema.Types.ObjectId, ref: 'CourseOffering' }, assignedSlots: [mongoose.Schema.Types.ObjectId] }] }, { timestamps: true });
export default mongoose.model('Schedule', scheduleSchema);
