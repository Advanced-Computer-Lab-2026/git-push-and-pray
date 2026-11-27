import mongoose from 'mongoose';
const scheduleSchema = new mongoose.Schema({ student: { type: mongoose.Schema.Types.ObjectId, ref: 'StudentProfile', required: true },
     term: { type: mongoose.Schema.Types.ObjectId, ref: 'AcademicTerm', required: true },
     // The "template" field in Schedule stores which group a normal student is currently in.
     template: { type: mongoose.Schema.Types.ObjectId, ref: 'ScheduleTemplate' },
     // Reqs 79-82: 'draft' -> 'ready_for_student_review' -> 'processed'; reopening a processed schedule returns it to 'draft'.
     status: { type: String, default: 'draft' },
     activityVersion: { type: Number, default: 0, min: 0 },
     // Reqs 80-82: audit of the last status change, the reopen reason, and whether pre-processing slot-change requests are open.
     statusChangedAt: Date,
     statusChangedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
     readyAt: Date,
     processedAt: Date,
     reopenedAt: Date,
     reopenReason: { type: String, trim: true },
     slotChangeRequestsOpen: { type: Boolean, default: false },
     // Req 63 & Req 69: selected mandatory courses & tracked selected credit hours.
     mandatoryCourses: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Course' }],
     selectedCreditHours: { type: Number, default: 0, min: 0 },
     // The project's term is the schedule term; companion courses require extra-hours settlement.
     bachelorProjectCourse: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', default: null },
     bachelorProjectHours: { type: Number, default: 0, min: 0 },
     bachelorProjectSeason: { type: String, enum: ['Winter', 'Spring'] },
     bachelorProjectAcademicYear: String,
     entries: [{ courseOffering: { type: mongoose.Schema.Types.ObjectId, ref: 'CourseOffering' },
         course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course' },
         extraHoursRequest: { type: mongoose.Schema.Types.ObjectId, ref: 'ExtraHoursRequest' },
         isMandatory: { type: Boolean, default: false },
         assignedSlots: [mongoose.Schema.Types.ObjectId] }] }, { timestamps: true, optimisticConcurrency: true });
scheduleSchema.index({ student: 1, term: 1 }, { unique: true });
scheduleSchema.index({ student: 1, bachelorProjectAcademicYear: 1 }, {
  unique: true, partialFilterExpression: { bachelorProjectAcademicYear: { $type: 'string' } },
});
export default mongoose.models.Schedule || mongoose.model('Schedule', scheduleSchema);
