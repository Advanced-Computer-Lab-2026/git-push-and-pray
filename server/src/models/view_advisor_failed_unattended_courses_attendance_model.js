import mongoose from 'mongoose';

const courseAttendanceSchema = new mongoose.Schema(
  {
    courseRecord: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'CourseRecord',
      required: true,
    },
    sessionKey: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
    sessionDate: {
      type: Date,
      required: true,
    },
    componentType: {
      type: String,
      enum: ['lecture', 'tutorial', 'lab', 'other'],
      default: 'other',
      required: true,
    },
    attended: {
      type: Boolean,
      required: true,
    },
  },
  { timestamps: true },
);

// A record and session key uniquely identify attendance for one class session.
courseAttendanceSchema.index(
  { courseRecord: 1, sessionKey: 1 },
  { unique: true },
);

export default mongoose.model('CourseAttendance', courseAttendanceSchema);
