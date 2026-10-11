import mongoose from 'mongoose';
const termSchema = new mongoose.Schema({ academicYear: String, season: String, dates: { termStart: Date, termEnd: Date, teachingStart: Date, teachingEnd: Date, advisingDeadline: Date, normalSwapDeadline: Date } }, { timestamps: true });
export default mongoose.model('AcademicTerm', termSchema);
