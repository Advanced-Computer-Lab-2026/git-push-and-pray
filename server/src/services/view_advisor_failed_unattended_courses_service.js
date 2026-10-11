import mongoose from 'mongoose';
import CourseAttendance from '../models/view_advisor_failed_unattended_courses_attendance_model.js';
import CourseRecord from '../models/view_advisor_failed_unattended_courses_course_record_model.js';
import StudentProfile from '../models/StudentProfile.js';
import { ROLES } from '../constants/roles.js';
import { AppError } from '../utils/AppError.js';

// Student IDs use the XX-XXXX format with 4 or 5 trailing digits (e.g. 64-1234, 64-12345).
const isStudentIdentifier = (id) =>
  mongoose.isValidObjectId(id) || /^\d{2}-\d{4,5}$/.test(id);

const ATTEMPT_ORDER = { regular: 0, 'first-makeup': 1, 'second-makeup': 2 };
const attemptTime = (record) => [
  new Date(record.term?.dates?.termStart || 0).getTime(),
  ATTEMPT_ORDER[record.attemptType] ?? 0,
];
const compareAttempts = (first, second) => {
  const [firstTime, firstAttempt] = attemptTime(first);
  const [secondTime, secondAttempt] = attemptTime(second);
  return firstTime - secondTime || firstAttempt - secondAttempt;
};

const findStudent = (id) =>
  StudentProfile.findOne(
    mongoose.isValidObjectId(id) ? { _id: id } : { studentId: id },
  );

const approvedRemovalIds = (values) => {
  if (values === undefined) return new Set();
  if (!Array.isArray(values) || values.some((value) => !mongoose.isValidObjectId(value))) {
    throw new AppError('Student profile has invalid approved mandatory-course removal IDs.', 500);
  }
  return new Set(values.map(String));
};

export function classifyCourseRecord({ attendedSessions, totalSessions, gradePercentage }) {
  const mandatoryReasons = [];
  const attendancePercentage = totalSessions
    ? (attendedSessions / totalSessions) * 100
    : null;

  if (attendancePercentage !== null && attendancePercentage < 70) {
    mandatoryReasons.push('unattended');
  }
  if (gradePercentage !== null && gradePercentage < 50) mandatoryReasons.push('failed');

  return { attendancePercentage, mandatoryReasons };
}

export async function getMandatoryCourseCandidates(id) {
  if (!isStudentIdentifier(id)) {
    throw new AppError('Student ID must be a valid ID.', 400);
  }
  if (mongoose.connection.readyState !== 1) {
    throw new AppError('Database is not connected.', 503);
  }

  // Accept either the Mongo profile ID or the university student ID.
  const student = await findStudent(id).populate('user', 'role').lean();
  if (!student || student.user?.role !== ROLES.ADVISING_STUDENT) {
    throw new AppError('Advising student not found.', 404);
  }

  const approvedRemovals = approvedRemovalIds(student.approvedMandatoryCourseRemovals);
  const records = (
    await CourseRecord.find({ student: student._id })
      .populate('course', 'code name creditHours courseType recommendedSemester')
      .populate('term', 'academicYear season dates')
      .lean()
  ).sort(compareAttempts);
  const attendanceRecords = records.length
    ? await CourseAttendance.find({
        courseRecord: { $in: records.map((record) => record._id) },
      }).lean()
    : [];
  const attendanceByRecord = new Map();
  for (const attendance of attendanceRecords) {
    const recordId = String(attendance.courseRecord);
    const counts = attendanceByRecord.get(recordId) || { attended: 0, total: 0 };
    counts.total += 1;
    if (attendance.attended) counts.attended += 1;
    attendanceByRecord.set(recordId, counts);
  }

  // Combine attempts for a course while retaining term-specific attendance and grade details.
  const candidatesByCourse = new Map();
  for (const record of records) {
    if (!record.course || !record.term) {
      throw new AppError('A student course record references a missing course or term.', 500);
    }
    const attendance = attendanceByRecord.get(String(record._id)) || {
      attended: 0,
      total: 0,
    };
    const { attendancePercentage, mandatoryReasons } = classifyCourseRecord({
      attendedSessions: attendance.attended,
      totalSessions: attendance.total,
      gradePercentage: record.gradePercentage,
    });
    const courseId = String(record.course._id);
    // Attempts are processed oldest first: a later graded attempt without failure or
    // non-attendance means the course was passed and is no longer a candidate.
    if (!mandatoryReasons.length) {
      if (record.gradePercentage !== null && record.gradePercentage !== undefined) {
        candidatesByCourse.delete(courseId);
      }
      continue;
    }
    if (approvedRemovals.has(courseId)) continue;

    const candidate = candidatesByCourse.get(courseId) || {
      ...record.course,
      mandatoryReasons: [],
      records: [],
    };
    for (const reason of mandatoryReasons) {
      if (!candidate.mandatoryReasons.includes(reason)) candidate.mandatoryReasons.push(reason);
    }
    candidate.records.push({
      term: record.term,
      attemptType: record.attemptType,
      attendedSessions: attendance.attended,
      totalSessions: attendance.total,
      attendancePercentage:
        attendancePercentage === null ? null : Number(attendancePercentage.toFixed(2)),
      gradePercentage: record.gradePercentage,
      mandatoryReasons,
    });
    candidatesByCourse.set(courseId, candidate);
  }

  return {
    student: {
      id: student._id,
      studentId: student.studentId,
    },
    mandatoryCourseCandidates: [...candidatesByCourse.values()],
  };
}
