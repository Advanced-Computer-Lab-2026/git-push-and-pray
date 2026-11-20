import mongoose from 'mongoose';
import AcademicTerm from '../models/AcademicTerm.js';
import Course from '../models/Course.js';
import Enrollment from '../models/Enrollment.js';
import ExtraHoursRequest from '../models/ExtraHoursRequest.js';
import StudentProfile from '../models/StudentProfile.js';
import User from '../models/User.js';
import CourseRecord from '../models/view_advisor_failed_unattended_courses_course_record_model.js';
import {
  COORDINATOR_DECISIONS,
  EXTRA_HOURS_CURRENCY,
  MAX_TOTAL_HOURS,
  PRICE_PER_HOUR,
  REQ83_COORDINATOR_DECISIONS,
  REQ83_SETTLEMENT_OPTIONS,
  REQ83_SETTLEMENT_STATUSES,
  pricePerHourFor,
} from '../constants/extraHours.js';
import { ROLES } from '../constants/roles.js';
import { AppError } from '../utils/AppError.js';
import { calculateExtraHoursLimits, isProbationStudent } from '../utils/creditHours.js';
import { validateBachelorCompanions } from './mandatoryCourseSelectionService.js';

const escapeRegex = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const roundMoney = (value) => Math.round(Number(value || 0) * 100) / 100;
const personOf = (user) =>
  user && typeof user === 'object'
    ? { id: String(user._id), fullName: user.fullName ?? null, email: user.email ?? null }
    : null;

const termOf = (term) =>
  term && typeof term === 'object' && term.academicYear
    ? { id: String(term._id), academicYear: term.academicYear, season: term.season, label: `${term.season} ${term.academicYear}` }
    : null;

export function presentApprovedRequest(request) {
  const courses = (request.courses || request.requestedCourses || []).map((item) => {
    const creditHours = Number(item.creditHours) || 0;
    const pricePerHour = Number(item.pricePerHour) || (item.isRepeated ? PRICE_PER_HOUR.REPEATED : PRICE_PER_HOUR.NEW);
    return {
      courseId: item.course ? String(item.course) : null,
      code: item.code || item.courseCode,
      name: item.name || item.courseTitle,
      creditHours,
      isRepeated: Boolean(item.isRepeated),
      pricePerHour,
      subtotal: roundMoney(creditHours * pricePerHour),
    };
  });

  return {
    id: String(request._id),
    term: termOf(request.term),
    advisor: personOf(request.advisor || request.requestingAdvisor),
    courses,
    totalHours: courses.reduce((sum, item) => sum + item.creditHours, 0),
    totalCost: roundMoney(courses.reduce((sum, item) => sum + item.subtotal, 0)),
    currency: request.currency || EXTRA_HOURS_CURRENCY,
    coordinatorDecision: request.coordinatorDecision,
    coordinatorNote: request.coordinatorNote || '',
    decidedBy: personOf(request.decidedBy),
    decidedAt: request.decidedAt ?? null,
    status: request.status,
    settlementOption: request.settlementOption ?? null,
    settlementStatus: request.settlementStatus,
    submittedAt: (request.submissionDate || request.createdAt) ?? null,
  };
}

export function presentExtraHoursRequest(doc) {
  const reqObj = doc && typeof doc.toObject === 'function' ? doc.toObject() : doc;
  const rawCourses = reqObj.requestedCourses?.length ? reqObj.requestedCourses : reqObj.courses || [];
  const courses = rawCourses.map((c) => {
    const creditHours = Number(c.creditHours) || 0;
    const pricePerHour = Number(c.pricePerHour) || (c.isRepeated ? PRICE_PER_HOUR.REPEATED : PRICE_PER_HOUR.NEW);
    return {
      course: c.course ? String(c.course._id || c.course) : null,
      code: c.code || c.courseCode || '',
      courseCode: c.courseCode || c.code || '',
      name: c.name || c.courseTitle || '',
      courseTitle: c.courseTitle || c.name || '',
      creditHours,
      isRepeated: Boolean(c.isRepeated),
      pricePerHour,
      subtotal: roundMoney(c.subtotal ?? creditHours * pricePerHour),
    };
  });

  const studentProfile = reqObj.studentProfile && typeof reqObj.studentProfile === 'object' ? reqObj.studentProfile : null;
  const studentUser = reqObj.student && typeof reqObj.student === 'object' ? reqObj.student : null;
  const advisorUser = reqObj.advisor && typeof reqObj.advisor === 'object' ? reqObj.advisor : reqObj.requestingAdvisor;

  return {
    id: String(reqObj._id),
    _id: String(reqObj._id),
    student: studentUser
      ? {
          id: String(studentUser._id),
          fullName: studentUser.fullName,
          email: studentUser.email,
        }
      : String(reqObj.student || ''),
    studentId: reqObj.studentId || studentProfile?.studentId || '',
    studentProfile: studentProfile ? String(studentProfile._id) : String(reqObj.studentProfile || ''),
    advisor: advisorUser
      ? {
          id: String(advisorUser._id),
          fullName: advisorUser.fullName,
          email: advisorUser.email,
        }
      : String(reqObj.advisor || reqObj.requestingAdvisor || ''),
    requestingAdvisor: advisorUser
      ? {
          id: String(advisorUser._id),
          fullName: advisorUser.fullName,
          email: advisorUser.email,
        }
      : String(reqObj.requestingAdvisor || reqObj.advisor || ''),
    term: termOf(reqObj.term),
    courses,
    requestedCourses: courses,
    totalHours: reqObj.totalHours ?? reqObj.totalRequestedHours ?? courses.reduce((s, c) => s + c.creditHours, 0),
    totalRequestedHours: reqObj.totalRequestedHours ?? reqObj.totalHours ?? courses.reduce((s, c) => s + c.creditHours, 0),
    totalCost: roundMoney(reqObj.totalCost ?? courses.reduce((s, c) => s + c.subtotal, 0)),
    currency: reqObj.currency || EXTRA_HOURS_CURRENCY,
    standardAllowance: reqObj.standardAllowance,
    graduatingWithinYear: Boolean(reqObj.graduatingWithinYear ?? reqObj.isGraduatingWithinOneYear),
    isGraduatingWithinOneYear: Boolean(reqObj.isGraduatingWithinOneYear ?? reqObj.graduatingWithinYear),
    eligibilityChecks: reqObj.eligibilityChecks || [],
    eligibilitySnapshot: reqObj.eligibilitySnapshot || null,
    advisorNote: reqObj.advisorNote || '',
    coordinatorDecision: reqObj.coordinatorDecision || REQ83_COORDINATOR_DECISIONS.PENDING,
    responseNote: (reqObj.responseNote || reqObj.coordinatorNote) ? (reqObj.responseNote || reqObj.coordinatorNote) : null,
    status: reqObj.status || 'Pending Approval',
    settlementOption: reqObj.settlementOption || REQ83_SETTLEMENT_OPTIONS.NONE,
    settlementStatus: reqObj.settlementStatus || REQ83_SETTLEMENT_STATUSES.NOT_APPLICABLE,
    submissionDate: reqObj.submissionDate || reqObj.createdAt,
    createdAt: reqObj.createdAt || reqObj.submissionDate,
    updatedAt: reqObj.updatedAt,
  };
}

async function findAdvisingStudent(id) {
  const key = String(id ?? '').trim();
  const filter = mongoose.isValidObjectId(key)
    ? { $or: [{ _id: key }, { user: key }] }
    : /^\d{2}-\d{4,5}$/.test(key)
      ? { studentId: key }
      : null;
  if (!filter) throw new AppError('Student ID must be a valid ID.', 400);

  const profile = await StudentProfile.findOne(filter)
    .populate('user', 'fullName email role accountStatus')
    .lean();
  if (!profile || profile.user?.role !== ROLES.ADVISING_STUDENT) {
    throw new AppError('Advising student not found.', 404);
  }
  return profile;
}

async function resolveActiveTerm(preferredTermId = null) {
  if (preferredTermId && mongoose.isValidObjectId(preferredTermId)) {
    const term = await AcademicTerm.findById(preferredTermId).lean();
    if (term) return term;
  }
  return (
    (await AcademicTerm.findOne({ status: 'Active' }).sort({ createdAt: -1 }).lean()) ||
    (await AcademicTerm.findOne().sort({ createdAt: -1 }).lean())
  );
}

async function isCourseRepeatedForStudent(studentUserId, studentProfileId, courseId, courseCode) {
  const codeRegex = courseCode ? new RegExp(`^${escapeRegex(courseCode)}$`, 'i') : null;

  // Check CourseRecord (failed, unattended, or past attempt)
  const recordFilter = { student: studentProfileId };
  if (courseId && mongoose.isValidObjectId(courseId)) {
    recordFilter.course = courseId;
  }
  const hasCourseRecord = await CourseRecord.exists(recordFilter);
  if (hasCourseRecord) return true;

  if (codeRegex && !courseId) {
    const courseDoc = await Course.findOne({ code: codeRegex }).select('_id').lean();
    if (courseDoc && (await CourseRecord.exists({ student: studentProfileId, course: courseDoc._id }))) {
      return true;
    }
  }

  // Check Enrollment
  const enrollmentFilter = { student: studentUserId };
  if (courseId && mongoose.isValidObjectId(courseId)) {
    enrollmentFilter.course = courseId;
  }
  const hasEnrollment = await Enrollment.exists(enrollmentFilter);
  if (hasEnrollment) return true;

  return false;
}

export async function getStudentExtraHoursEligibility(advisorUserId, studentIdentifier) {
  const profile = await findAdvisingStudent(studentIdentifier);
  const limits = calculateExtraHoursLimits(profile);

  const activeExisting = await ExtraHoursRequest.findOne({
    student: profile.user._id,
    status: { $in: ['Pending Approval', 'Pending', 'Awaiting Payment Choice'] },
  })
    .sort({ createdAt: -1 })
    .lean();

  const failedRecords = await CourseRecord.find({
    student: profile._id,
    mandatoryReasons: { $in: ['failed', 'unattended'] },
  })
    .populate('course', 'code name creditHours courseType')
    .lean();

  const candidateCourses = failedRecords
    .filter((r) => r.course && r.course.code)
    .map((r) => ({
      courseId: String(r.course._id),
      code: r.course.code,
      name: r.course.name,
      creditHours: Number(r.course.creditHours) || 0,
      isRepeated: true,
      pricePerHour: PRICE_PER_HOUR.REPEATED,
    }));

  return {
    student: {
      id: String(profile.user._id),
      profileId: String(profile._id),
      studentId: profile.studentId,
      fullName: profile.user.fullName,
      email: profile.user.email,
      major: profile.major,
      currentSemester: profile.currentSemester,
      gpa: profile.gpa ?? null,
      academicStanding: profile.academicStanding || 'Good Standing',
    },
    limits: {
      standardAllowance: limits.standardAllowance,
      isProbation: limits.isProbation,
      isGraduatingWithinOneYear: limits.isGraduatingWithinOneYear,
      maxAllowedExtraHours: limits.maxAllowedExtraHours,
      maxTotalHours: limits.maxTotalHours,
      canRequestExtraHours: limits.canRequestExtraHours && !activeExisting,
      blockReason: activeExisting
        ? 'This student already has an active extra-hours request pending approval or awaiting payment choice.'
        : limits.blockReason,
    },
    hasActiveRequest: Boolean(activeExisting),
    activeRequest: activeExisting
      ? {
          id: String(activeExisting._id),
          status: activeExisting.status,
          totalHours: activeExisting.totalHours,
          totalCost: activeExisting.totalCost,
          createdAt: activeExisting.createdAt,
        }
      : null,
    pricing: {
      repeatedPricePerHour: PRICE_PER_HOUR.REPEATED,
      repeatedRatePerHour: PRICE_PER_HOUR.REPEATED,
      newPricePerHour: PRICE_PER_HOUR.NEW,
      newRatePerHour: PRICE_PER_HOUR.NEW,
      currency: EXTRA_HOURS_CURRENCY,
      maxTotalHours: MAX_TOTAL_HOURS,
    },
    candidateCourses,
  };
}

export async function createExtraHoursRequest(advisorUserId, body = {}, { bachelorCompanions = false } = {}) {
  if (!advisorUserId || !mongoose.isValidObjectId(advisorUserId)) {
    throw new AppError('Authentication is required.', 401);
  }

  const {
    studentId,
    student,
    courses,
    requestedCourses,
    isGraduatingWithinOneYear,
    graduatingWithinYear,
    advisorNote,
    termId,
  } = body;

  const targetIdentifier = studentId || student;
  if (!targetIdentifier) {
    throw new AppError('A valid advising student ID is required.', 400);
  }

  const profile = await findAdvisingStudent(targetIdentifier);

  // If the student has no assigned advisor, link this advisor
  if (!profile.advisor && !bachelorCompanions) {
    await StudentProfile.updateOne({ _id: profile._id }, { $set: { advisor: advisorUserId } });
    profile.advisor = advisorUserId;
  }

  // 1. Probation Rule: Probation students cannot receive extra hours under any circumstance.
  if (isProbationStudent(profile)) {
    throw new AppError(
      'Probation students (academic standing Probation or GPA >= 3.70) cannot receive extra credit hours under any circumstance.',
      422,
    );
  }

  // Check if an active pending/awaiting request already exists
  const activeExisting = await ExtraHoursRequest.findOne({
    student: profile.user._id,
    status: { $in: ['Pending Approval', 'Pending', 'Awaiting Payment Choice'] },
  }).lean();
  if (activeExisting) {
    throw new AppError(
      'This student already has an active extra-hours request pending approval or awaiting payment choice.',
      409,
    );
  }

  // 2. Validate course list
  const rawList = requestedCourses?.length ? requestedCourses : courses;
  if (!Array.isArray(rawList) || rawList.length === 0) {
    throw new AppError('At least one course must be specified for the extra-hours request.', 400);
  }

  const isGraduating =
    isGraduatingWithinOneYear !== undefined
      ? Boolean(isGraduatingWithinOneYear)
      : graduatingWithinYear !== undefined
        ? Boolean(graduatingWithinYear)
        : Boolean(profile.graduatingWithinYear || Number(profile.currentSemester) >= 8);

  const limits = calculateExtraHoursLimits(profile, { isGraduatingWithinOneYear: isGraduating });

  const term = await resolveActiveTerm(termId);
  if (termId && String(term?._id) !== String(termId)) throw new AppError('Academic term not found.', 404);
  const catalogCourses = [];
  const itemizedCourses = [];
  const seenCodes = new Set();

  for (const item of rawList) {
    if (!item || typeof item !== 'object') {
      throw new AppError('Each course item must be a valid object.', 400);
    }
    const code = String(item.code || item.courseCode || '').trim().toUpperCase();
    if (!code) {
      throw new AppError('Each course must have a course code.', 400);
    }
    if (seenCodes.has(code)) {
      throw new AppError(`Duplicate course ${code} in extra-hours request.`, 400);
    }
    seenCodes.add(code);

    const creditHours = Number(item.creditHours);
    if (!Number.isInteger(creditHours) || creditHours < 1) {
      throw new AppError(`Course ${code} must specify a positive integer credit hours.`, 400);
    }

    let courseDoc = null;
    if (item.course && mongoose.isValidObjectId(item.course)) {
      courseDoc = await Course.findById(item.course).lean();
    }
    if (!courseDoc) {
      courseDoc = await Course.findOne({
        $or: [{ code }, { codeKey: code.toLowerCase() }],
      }).lean();
    }

    catalogCourses.push(courseDoc);
    const name = String(item.name || item.courseTitle || courseDoc?.name || `${code} Course`).trim();

    // Determine whether repeated
    let isRepeated = false;
    if (typeof item.isRepeated === 'boolean' && !bachelorCompanions) {
      isRepeated = item.isRepeated;
    } else {
      isRepeated = await isCourseRepeatedForStudent(
        profile.user._id,
        profile._id,
        courseDoc?._id,
        code,
      );
    }

    const pricePerHour = pricePerHourFor(isRepeated);
    const subtotal = roundMoney(creditHours * pricePerHour);

    itemizedCourses.push({
      course: courseDoc?._id || (item.course && mongoose.isValidObjectId(item.course) ? item.course : null),
      code,
      courseCode: code,
      name,
      courseTitle: name,
      creditHours,
      isRepeated,
      pricePerHour,
      subtotal,
    });
  }

  const bachelor = await validateBachelorCompanions(profile, term?._id, catalogCourses);
  if (bachelorCompanions && !bachelor) throw new AppError('Add the bachelor project first.', 409);
  if (bachelor && itemizedCourses.some((item, index) =>
    item.creditHours !== Number(catalogCourses[index]?.creditHours) ||
    item.code !== String(catalogCourses[index]?.code).trim().toUpperCase())) {
    throw new AppError('Companion course codes and hours must match the published catalog.', 400);
  }
  const totalRequestedHours = itemizedCourses.reduce((sum, c) => sum + c.creditHours, 0);
  const totalCost = roundMoney(itemizedCourses.reduce((sum, c) => sum + c.subtotal, 0));

  if (totalRequestedHours <= 0) {
    throw new AppError('Total requested extra hours must be at least 1 credit hour.', 400);
  }

  // 3. Rule: Non-graduating students may request at most 3 extra hours
  if (!isGraduating && totalRequestedHours > limits.maxAllowedExtraHours) {
    throw new AppError(
      `Students not graduating within one year may request at most 3 extra credit hours above their standard allowance (requested: ${totalRequestedHours} hrs, max allowed: ${limits.maxAllowedExtraHours} hrs).`,
      422,
    );
  }

  // 4. Hard cap: standard allowance + requested hours <= 34
  const resultingTotalHours = limits.standardAllowance + totalRequestedHours;
  if (resultingTotalHours > MAX_TOTAL_HOURS) {
    throw new AppError(
      `Total credit hours cannot exceed the ${MAX_TOTAL_HOURS}-hour hard cap (standard allowance: ${limits.standardAllowance} hrs + requested: ${totalRequestedHours} hrs = ${resultingTotalHours} hrs > ${MAX_TOTAL_HOURS} hrs).`,
      422,
    );
  }

  if (totalRequestedHours > limits.maxAllowedExtraHours) {
    throw new AppError(
      `Requested extra hours (${totalRequestedHours} hrs) exceed the maximum allowed extra hours (${limits.maxAllowedExtraHours} hrs).`,
      422,
    );
  }

  const eligibilitySnapshot = {
    gpa: profile.gpa ?? null,
    academicStanding: profile.academicStanding || 'Good Standing',
    isProbation: false,
    currentSemester: profile.currentSemester ?? null,
    standardAllowance: limits.standardAllowance,
    isGraduatingWithinOneYear: isGraduating,
    maxAllowedExtraHours: limits.maxAllowedExtraHours,
    resultingTotalHours,
  };

  const eligibilityChecks = [
    {
      rule: 'Not on academic probation',
      passed: true,
      detail: `Standing: ${profile.academicStanding || 'Good Standing'}`,
    },
    {
      rule: `Total hours do not exceed ${MAX_TOTAL_HOURS}`,
      passed: true,
      detail: `${limits.standardAllowance} + ${totalRequestedHours} = ${resultingTotalHours} hrs`,
    },
    {
      rule: isGraduating
        ? `Graduating within one year: up to the ${MAX_TOTAL_HOURS}-hour maximum`
        : 'Not graduating within one year: at most 3 hours above the allowance',
      passed: true,
      detail: `Limit ${limits.maxAllowedExtraHours} extra hours`,
    },
  ];

  const created = await ExtraHoursRequest.create({
    student: profile.user._id,
    studentProfile: profile._id,
    studentId: profile.studentId,
    advisor: advisorUserId,
    requestingAdvisor: advisorUserId,
    term: term?._id || null,
    courses: itemizedCourses,
    requestedCourses: itemizedCourses,
    totalHours: totalRequestedHours,
    totalRequestedHours,
    totalCost,
    currency: EXTRA_HOURS_CURRENCY,
    standardAllowance: limits.standardAllowance,
    graduatingWithinYear: isGraduating,
    isGraduatingWithinOneYear: isGraduating,
    eligibilityChecks,
    eligibilitySnapshot,
    advisorNote: typeof advisorNote === 'string' ? advisorNote.trim() : '',
    coordinatorDecision: REQ83_COORDINATOR_DECISIONS.PENDING,
    responseNote: null,
    coordinatorNote: '',
    status: 'Pending Approval',
    settlementOption: REQ83_SETTLEMENT_OPTIONS.NONE,
    settlementStatus: REQ83_SETTLEMENT_STATUSES.NOT_APPLICABLE,
    submissionDate: new Date(),
  });

  await StudentProfile.updateOne(
    { _id: profile._id },
    { $addToSet: { pendingRequestTypes: 'Extra Hours' } },
  );

  const populated = await ExtraHoursRequest.findById(created._id)
    .populate({ path: 'student', select: 'fullName email', model: User })
    .populate({ path: 'studentProfile', select: 'studentId major currentSemester', model: StudentProfile })
    .populate({ path: 'advisor', select: 'fullName email', model: User })
    .populate({ path: 'requestingAdvisor', select: 'fullName email', model: User })
    .populate({ path: 'term', select: 'academicYear season', model: AcademicTerm })
    .lean();

  return presentExtraHoursRequest(populated);
}

function ensureReady(userId) {
  if (!userId || !mongoose.isValidObjectId(userId)) {
    throw new AppError('Authenticated student ID is missing or invalid.', 401);
  }
  if (mongoose.connection.readyState !== 1) throw new AppError('Database is not connected.', 503);
}

const approvedQuery = (filter) =>
  ExtraHoursRequest.find(filter)
    .populate({ path: 'advisor', select: 'fullName email', model: User })
    .populate({ path: 'requestingAdvisor', select: 'fullName email', model: User })
    .populate({ path: 'decidedBy', select: 'fullName email', model: User })
    .populate({ path: 'term', select: 'academicYear season', model: AcademicTerm })
    .sort({ decidedAt: -1, _id: -1 })
    .lean();

export async function listApprovedRequestsForStudent(userId) {
  ensureReady(userId);
  const requests = await approvedQuery({
    student: userId,
    coordinatorDecision: { $in: [COORDINATOR_DECISIONS.APPROVED, 'Approved', 'approved'] },
  });
  return requests.map(presentApprovedRequest);
}

export async function getApprovedRequestForStudent(userId, requestId) {
  ensureReady(userId);
  if (!mongoose.isValidObjectId(requestId)) throw new AppError('Invalid extra-hours request ID.', 400);
  const [request] = await approvedQuery({
    _id: requestId,
    student: userId,
    coordinatorDecision: { $in: [COORDINATOR_DECISIONS.APPROVED, 'Approved', 'approved'] },
  });
  if (!request) throw new AppError('Approved extra-hours request not found.', 404);
  return presentApprovedRequest(request);
}

export async function getExtraHoursRequestDetails(requestId) {
  if (!mongoose.isValidObjectId(requestId)) {
    throw new AppError('Invalid extra-hours request ID.', 400);
  }
  const request = await ExtraHoursRequest.findById(requestId)
    .populate({ path: 'student', select: 'fullName email', model: User })
    .populate({ path: 'studentProfile', select: 'studentId major currentSemester', model: StudentProfile })
    .populate({ path: 'advisor', select: 'fullName email', model: User })
    .populate({ path: 'requestingAdvisor', select: 'fullName email', model: User })
    .populate({ path: 'decidedBy', select: 'fullName email', model: User })
    .populate({ path: 'term', select: 'academicYear season', model: AcademicTerm })
    .lean();
  if (!request) {
    throw new AppError('Extra-hours request not found.', 404);
  }
  return presentExtraHoursRequest(request);
}
