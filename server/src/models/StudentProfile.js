import mongoose from 'mongoose';

/**
 * StudentProfile Model
 * 
 * Educational note:
 * - 'user' is marked unique to enforce a strict 1-to-1 relationship with the User collection.
 * - Captures GUC academic-specific attributes (Student ID, Major, Academic Standing, Assigned Advisor,
 *   and Schedule Status) required for Normal and Advising Students in Requirement 4.
 */
const studentProfileSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
    },
    studentId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      // GUC student identification format, e.g. "55-12345"
    },
    studentType: {
      type: String,
      enum: ['Normal', 'Advising'],
      default: 'Normal',
      // Determines whether student is on standard track or specialized academic advising
    },
    major: {
      type: String,
      required: true,
      trim: true,
      // e.g. "Computer Science & Engineering (CSEN)" or "Digital Media Engineering (DMET)"
    },
    currentSemester: {
      type: Number,
      required: true,
      min: 1,
      max: 10,
    },
    academicStanding: {
      type: String,
      default: 'Good Standing',
      // Tracks academic warnings or probation status critical for advising workflows
    },
    advisor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      // Reference to the assigned faculty advisor (when applicable)
    },
    scheduleStatus: {
      type: String,
      enum: ['Draft', 'Pending Advisor Review', 'Approved', 'Registered'],
      default: 'Draft',
      // Indicates current lifecycle status of the student's timetable schedule
    },
  },
  { timestamps: true }
);

export default mongoose.model('StudentProfile', studentProfileSchema);
