import mongoose from 'mongoose';
const courseSchema = new mongoose.Schema({ code: { type: String, required: true, unique: true }, name: { type: String, required: true }, creditHours: Number, courseType: String, faculty: String, recommendedSemester: Number, offeringSeasons: [String], prerequisites: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Course' }] }, { timestamps: true });
export default mongoose.model('Course', courseSchema);
