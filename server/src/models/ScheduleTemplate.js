//Requirment 28  
import mongoose from 'mongoose';

const { ObjectId } = mongoose.Schema.Types;

const templateCourseSchema = new mongoose.Schema({
  offering: { type: ObjectId, ref: 'CourseOffering', required: true },
  slots: [{ type: ObjectId, required: true }],
}, { _id: false });

const scheduleTemplateSchema = new mongoose.Schema({
  term: { type: ObjectId, ref: 'AcademicTerm', required: true },
  major: { type: String, enum: ['CS', 'DMET'], required: true },
  semester: { type: Number, min: 1, max: 10, required: true },
  groupNumber: { type: Number, min: 1, required: true },
  courses: { type: [templateCourseSchema], default: [] },
  published: { type: Boolean, default: false },
  createdBy: { type: ObjectId, ref: 'User' },
}, { timestamps: true });

scheduleTemplateSchema.index({ term: 1, major: 1, semester: 1, groupNumber: 1 }, { unique: true });

export default mongoose.model('ScheduleTemplate', scheduleTemplateSchema);