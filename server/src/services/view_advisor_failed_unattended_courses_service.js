import mongoose from 'mongoose';
import CourseAttendance from '../models/view_advisor_failed_unattended_courses_attendance_model.js';
import CourseRecord from '../models/view_advisor_failed_unattended_courses_course_record_model.js';
import StudentProfile from '../models/StudentProfile.js';
import '../models/User.js';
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
    mongoose.isValidObjectId(id)
      ? { $or: [{ _id: id }, { user: id }] }
      : { studentId: id },
  );

const approvedRemovalIds = (values) => {
  if (values === undefined) return new Set();
  if (!Array.isArray(values) || values.some((value) => !mongoose.isValidObjectId(value))) {
    throw new AppError('Student profile has invalid approved mandatory-course removal IDs.', 500);
  }
  return new Set(values.map(String));
};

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
  const records = await CourseRecord.find({ student: student._id })
    .populate('course', 'code name creditHours courseType recommendedSemester')
    .populate('term', 'academicYear season')
    .lean();

  // Combine attempts for each course, using the explicitly stored mandatory reasons.
  const candidatesByCourse = new Map();
  for (const record of records) {
    if (!record.course || !record.term) {
      throw new AppError('A student course record references a missing course or term.', 500);
    }
    const mandatoryReasons = [...new Set(record.mandatoryReasons || [])];
    if (!mandatoryReasons.length || approvedRemovals.has(String(record.course._id))) continue;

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
  const { attemptType = 'regular', gradePercentage = null, mandatoryReasons = [] } = data;
  if (!['regular', 'first-makeup', 'second-makeup'].includes(attemptType)) {
    throw new AppError('attemptType must be regular, first-makeup, or second-makeup.', 400);
  }
  if (
    !Array.isArray(mandatoryReasons) ||
    mandatoryReasons.some((reason) => !['failed', 'unattended'].includes(reason))
  ) {
    throw new AppError('mandatoryReasons must contain only failed or unattended.', 400);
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
    { $set: { gradePercentage, mandatoryReasons: [...new Set(mandatoryReasons)] } },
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
