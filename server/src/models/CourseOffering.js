import mongoose from 'mongoose';

const slotSchema = new mongoose.Schema(
  {
    componentType: {
      type: String,
      required: [true, 'Slot type is required'],
      enum: {
        values: ['lecture', 'tutorial', 'lab'],
        message: 'Slot type must be lecture, tutorial, or lab',
      },
      lowercase: true,
      trim: true,
      alias: 'type',
    },
    groupNumber: {
      type: String,
      required: [true, 'Group number is required'],
      trim: true,
    },
    day: {
      type: String,
      required: [true, 'Day is required'],
      enum: {
        values: ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
        message: 'Invalid day of the week',
      },
      trim: true,
    },
    startTime: {
      type: String,
      required: [true, 'Start time is required'],
      trim: true,
    },
    endTime: {
      type: String,
      required: [true, 'End time is required'],
      trim: true,
    },
    location: {
      type: String,
      required: [true, 'Room/Location is required'],
      trim: true,
      alias: 'room',
    },
    capacity: {
      type: Number,
      required: [true, 'Maximum capacity is required'],
      min: [1, 'Capacity must be at least 1'],
      alias: 'maxCapacity',
    },
    assignedStudentsCount: {
      type: Number,
      default: 0,
      min: [0, 'Assigned student count cannot be negative'],
    },
  },
  {
    _id: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  },
);

slotSchema.virtual('remainingCapacity').get(function () {
  const total = this.capacity ?? this.maxCapacity ?? 0;
  const assigned = this.assignedStudentsCount ?? 0;
  return Math.max(0, total - assigned);
});

const offeringSchema = new mongoose.Schema(
  {
    course: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Course',
      required: [true, 'Course reference is required'],
    },
    term: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AcademicTerm',
      required: [true, 'Academic term reference is required'],
    },
    academicYear: {
      type: String,
      trim: true,
    },
    instructors: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
      },
    ],
    eligibleGroups: [
      {
        type: String,
        trim: true,
      },
    ],
    published: {
      type: Boolean,
      default: false,
    },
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
