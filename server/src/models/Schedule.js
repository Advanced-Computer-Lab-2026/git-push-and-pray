import mongoose from 'mongoose';
const scheduleSchema = new mongoose.Schema({ student: { type: mongoose.Schema.Types.ObjectId, ref: 'StudentProfile', required: true },
     term: { type: mongoose.Schema.Types.ObjectId, ref: 'AcademicTerm', required: true },
     // The "template" field in Schedule stores which group a normal student is currently in.
     template: { type: mongoose.Schema.Types.ObjectId, ref: 'ScheduleTemplate' },
     // Reqs 79-82: 'draft' -> 'ready_for_student_review' -> 'processed'; reopening a processed schedule returns it to 'draft'.
     status: { type: String, default: 'draft' },
     // Reqs 80-82: audit of the last status change, the reopen reason, and whether pre-processing slot-change requests are open.
     statusChangedAt: Date,
     statusChangedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
     readyAt: Date,
     processedAt: Date,
     reopenedAt: Date,
     reopenReason: { type: String, trim: true },
     slotChangeRequestsOpen: { type: Boolean, default: false },
     entries: [{ courseOffering: { type: mongoose.Schema.Types.ObjectId, ref: 'CourseOffering' },
         assignedSlots: [mongoose.Schema.Types.ObjectId] }] }, { timestamps: true });
export default mongoose.model('Schedule', scheduleSchema);
