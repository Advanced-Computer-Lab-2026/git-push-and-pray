import mongoose from 'mongoose';
const offeringSchema = new mongoose.Schema({ course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true }, term: { type: mongoose.Schema.Types.ObjectId, ref: 'AcademicTerm', required: true }, instructors: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }], eligibleGroups: [String], published: { type: Boolean, default: false }, slots: [{ componentType: String, day: String, startTime: String, endTime: String, location: String, capacity: Number }] }, { timestamps: true });
export default mongoose.model('CourseOffering', offeringSchema);
