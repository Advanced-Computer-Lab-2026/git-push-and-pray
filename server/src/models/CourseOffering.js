import mongoose from 'mongoose';

const slotSchema = new mongoose.Schema(
  {
    componentType: {
      type: String,
      required: true,
      enum: ['lecture', 'tutorial', 'lab'],
      lowercase: true,
      trim: true,
      alias: 'type',
    },
    groupNumber: {
      type: String,
      required: true,
      trim: true,
    },
    day: {
      type: String,
      required: true,
      enum: ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
      trim: true,
    },
    startTime: { type: String, required: true, trim: true },
    endTime: { type: String, required: true, trim: true },
    location: { type: String, required: true, trim: true, alias: 'room' },
    capacity: { type: Number, required: true, min: 1, alias: 'maxCapacity' },
    assignedStudentsCount: { type: Number, default: 0, min: 0 },
  },
  {
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  },
);

slotSchema.virtual('remainingCapacity').get(function () {
  return Math.max(0, this.capacity - this.assignedStudentsCount);
});

const offeringSchema = new mongoose.Schema(
  {
    course: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Course',
      required: true,
    },
    term: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AcademicTerm',
      required: true,
    },
    academicYear: { type: String, trim: true },
    instructors: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    eligibleGroups: [{ type: String, trim: true }],
    published: { type: Boolean, default: false },
    slots: [slotSchema],
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  },
);

offeringSchema.index({ course: 1, term: 1 }, { unique: true });

export default mongoose.model('CourseOffering', offeringSchema);
