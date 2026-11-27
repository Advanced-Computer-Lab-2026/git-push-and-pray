import mongoose from 'mongoose';

// GUC teaching week
export const DAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday'];
export const SLOT_TYPES = ['lecture', 'tutorial', 'lab'];
export const SEASONS = ['Winter', 'Spring', 'Summer'];

const TIME_FORMAT = /^([01]\d|2[0-3]):[0-5]\d$/; // HH:mm

// One lecture / tutorial / lab slot
export const slotSchema = new mongoose.Schema(
  {
    type: { type: String, enum: SLOT_TYPES, required: true },
    groupNumber: { type: String, required: true, trim: true },
    day: { type: String, enum: DAYS, required: true },
    startTime: { type: String, required: true, match: TIME_FORMAT },
    endTime: { type: String, required: true, match: TIME_FORMAT },
    room: { type: String, trim: true },
    instructor: { type: String, trim: true },
  },
  { _id: false },
);

// A course together with the slots a student (or a standard group) attends
export const scheduledCourseSchema = new mongoose.Schema(
  {
    courseCode: { type: String, required: true, trim: true },
    courseName: { type: String, required: true, trim: true },
    creditHours: { type: Number, required: true, min: 0 },
    extraHoursRequest: { type: mongoose.Schema.Types.ObjectId, ref: 'ExtraHoursRequest' },
    slots: { type: [slotSchema], default: [] },
  },
  { _id: false },
);

export const termSchema = new mongoose.Schema(
  {
    academicYear: { type: String, required: true, trim: true }, // e.g. '2026-2027'
    season: { type: String, enum: SEASONS, required: true },
  },
  { _id: false },
);
