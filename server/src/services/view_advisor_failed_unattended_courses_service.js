import mongoose from 'mongoose';
import AcademicTerm from '../models/AcademicTerm.js';
import CourseAttendance from '../models/view_advisor_failed_unattended_courses_attendance_model.js';
import Course from '../models/Course.js';
import CourseRecord from '../models/view_advisor_failed_unattended_courses_course_record_model.js';
import StudentProfile from '../models/StudentProfile.js';
import { AppError } from '../utils/AppError.js';

const isStudentIdentifier = (id) =>
  mongoose.isValidObjectId(id) || /^\d{2}-\d{5}$/.test(id);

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
  const student = await findStudent(id).lean();
  if (!student) throw new AppError('Student not found.', 404);

  const approvedRemovals = approvedRemovalIds(student.approvedMandatoryCourseRemovals);
  const records = await CourseRecord.find({ student: student._id })
    .populate('course', 'code name creditHours courseType recommendedSemester')
    .populate('term', 'academicYear season')
    .lean();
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
    if (!mandatoryReasons.length || approvedRemovals.has(String(record.course._id))) continue;

    const courseId = String(record.course._id);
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

export async function saveCourseRecord(studentId, courseId, data) {
  if (!isStudentIdentifier(studentId) || !mongoose.isValidObjectId(courseId)) {
    throw new AppError('Student ID or course ID is invalid.', 400);
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new AppError('Course record data must be a JSON object.', 400);
  }
  if (!mongoose.isValidObjectId(data?.termId)) {
    throw new AppError('A valid termId is required.', 400);
  }
  const { attemptType = 'regular', gradePercentage = null } = data;
  if (!['regular', 'first-makeup', 'second-makeup'].includes(attemptType)) {
    throw new AppError('attemptType must be regular, first-makeup, or second-makeup.', 400);
  }
  if (
    gradePercentage !== null &&
    (typeof gradePercentage !== 'number' ||
      !Number.isFinite(gradePercentage) ||
      gradePercentage < 0 ||
      gradePercentage > 100)
  ) {
    throw new AppError('gradePercentage must be a number from 0 to 100 or null.', 400);
  }
  if (mongoose.connection.readyState !== 1) {
    throw new AppError('Database is not connected.', 503);
  }

  const student = await findStudent(studentId);
  if (!student) throw new AppError('Student not found.', 404);
  const [courseExists, termExists] = await Promise.all([
    Course.exists({ _id: courseId }),
    AcademicTerm.exists({ _id: data.termId }),
  ]);
  if (!courseExists) throw new AppError('Course not found.', 404);
  if (!termExists) throw new AppError('Academic term not found.', 404);

  return CourseRecord.findOneAndUpdate(
    { student: student._id, course: courseId, term: data.termId, attemptType },
    { $set: { gradePercentage } },
    { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true },
  )
    .populate('course', 'code name creditHours courseType recommendedSemester')
    .populate('term', 'academicYear season')
    .lean();
}

export async function saveCourseAttendance(studentId, courseId, sessionKey, data) {
  if (!isStudentIdentifier(studentId) || !mongoose.isValidObjectId(courseId)) {
    throw new AppError('Student ID or course ID is invalid.', 400);
  }
  if (typeof sessionKey !== 'string' || !sessionKey.trim() || sessionKey.length > 100) {
    throw new AppError('sessionKey must be a non-empty string of at most 100 characters.', 400);
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new AppError('Attendance data must be a JSON object.', 400);
  }
  if (!mongoose.isValidObjectId(data.termId)) {
    throw new AppError('A valid termId is required.', 400);
  }
  if (typeof data.attended !== 'boolean') {
    throw new AppError('attended must be true or false.', 400);
  }
  const sessionDate = new Date(data.sessionDate);
  if (!data.sessionDate || Number.isNaN(sessionDate.getTime())) {
    throw new AppError('A valid sessionDate is required.', 400);
  }
  const componentType = data.componentType || 'other';
  if (!['lecture', 'tutorial', 'lab', 'other'].includes(componentType)) {
    throw new AppError('componentType must be lecture, tutorial, lab, or other.', 400);
  }
  const attemptType = data.attemptType || 'regular';
  if (!['regular', 'first-makeup', 'second-makeup'].includes(attemptType)) {
    throw new AppError('attemptType must be regular, first-makeup, or second-makeup.', 400);
  }
  if (mongoose.connection.readyState !== 1) {
    throw new AppError('Database is not connected.', 503);
  }

  const student = await findStudent(studentId);
  if (!student) throw new AppError('Student not found.', 404);
  const courseRecord = await CourseRecord.findOne({
    student: student._id,
    course: courseId,
    term: data.termId,
    attemptType,
  });
  if (!courseRecord) {
    throw new AppError('Create the student course record before recording attendance.', 404);
  }

  return CourseAttendance.findOneAndUpdate(
    { courseRecord: courseRecord._id, sessionKey: sessionKey.trim() },
    { $set: { sessionDate, componentType, attended: data.attended } },
    { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true },
  )
    .populate('courseRecord')
    .lean();
}
