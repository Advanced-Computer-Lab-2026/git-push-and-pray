import Course from '../models/Course.js';
import CourseOffering from '../models/CourseOffering.js';
import RemovalRequest from '../models/RemovalRequest.js';
import Schedule from '../models/Schedule.js';
import StudentProfile from '../models/StudentProfile.js';
import StudentSchedule from '../models/StudentSchedule.js';
import User from '../models/User.js';
import { ROLES } from '../constants/roles.js';
import {
  DEFERRAL_HOURS_THRESHOLD,
  MAKEUP_TYPES,
  REASON_MAX_LENGTH,
  REMOVAL_CATEGORIES,
  REMOVAL_STATUSES,
  RESPONSE_NOTE_MAX_LENGTH,
  RESTRICTED_SUBJECT_PAIRS,
  subjectOfCode,
} from '../constants/removalRequest.js';
import { AppError } from '../utils/AppError.js';
import { computeScheduleSelectedHours } from '../utils/creditHours.js';
import { loadCompletedResults } from '../utils/transcript.js';
import { getMandatoryCourseCandidates } from './view_advisor_failed_unattended_courses_service.js';
import { COORDINATOR_REQUEST_EVENTS, notifyCoordinatorsOfRequest } from './coordinatorNotificationService.js';

const OBJECT_ID = /^[0-9a-fA-F]{24}$/;

// Accepts the profile id, the user id, or the GUC student id (like the Req 61 page).
async function findAdvisingStudent(id) {
  const key = String(id ?? '').trim();
  const filter = OBJECT_ID.test(key)
    ? { $or: [{ _id: key }, { user: key }] }
    : /^\d{2}-\d{4,5}$/.test(key)
      ? { studentId: key }
      : null;
  if (!filter) throw new AppError('Student ID must be a valid ID.', 400);
  const profile = await StudentProfile.findOne(filter).populate('user', 'role').lean();
  if (!profile || profile.user?.role !== ROLES.ADVISING_STUDENT) throw new AppError('Advising student not found.', 404);
  return profile;
}

const present = (request) => ({
  id: String(request._id),
  studentId: String(request.student),
  courseId: String(request.course),
  advisorId: String(request.advisor),
  category: request.category,
  makeupType: request.makeupType ?? null,
  reason: request.reason,
  status: request.status,
  createdAt: request.createdAt,
});

function validateBody(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new AppError('Request body must be a JSON object.', 400);
  const { courseId, category, makeupType, reason } = body;
  if (typeof courseId !== 'string' || !OBJECT_ID.test(courseId)) throw new AppError('A valid courseId is required.', 400);
  if (!Object.values(REMOVAL_CATEGORIES).includes(category)) {
    throw new AppError(`category must be one of: ${Object.values(REMOVAL_CATEGORIES).join(', ')}.`, 400);
  }
  if (category === REMOVAL_CATEGORIES.MAKEUP && !MAKEUP_TYPES.includes(makeupType)) {
    throw new AppError(`makeupType must be one of: ${MAKEUP_TYPES.join(', ')}.`, 400);
  }
  const text = typeof reason === 'string' ? reason.trim() : '';
  if (!text) throw new AppError('A reason is required.', 400);
  if (text.length > REASON_MAX_LENGTH) throw new AppError(`The reason must be at most ${REASON_MAX_LENGTH} characters.`, 400);
  return {
    courseId,
    category,
    makeupType: category === REMOVAL_CATEGORIES.MAKEUP ? makeupType : undefined,
    reason: text,
  };
}

// Codes of the other courses the student takes this term: draft schedule offerings and the student-facing copy.
async function currentTermCourseCodes(profile) {
  const codes = new Set();
  const schedule = await Schedule.findOne({ student: profile._id }).sort({ updatedAt: -1 }).lean();
  if (schedule?.entries?.length) {
    const offerings = await CourseOffering.find({ _id: { $in: schedule.entries.map((entry) => entry.courseOffering) } })
      .populate('course', 'code')
      .lean();
    offerings.forEach((offering) => offering.course?.code && codes.add(offering.course.code));
  }
  const copy = await StudentSchedule.findOne({ studentProfile: profile._id }).sort({ updatedAt: -1 }).lean();
  (copy?.courses || []).forEach((course) => course.courseCode && codes.add(course.courseCode));
  return [...codes];
}

// Eligibility from stored data. Returns when allowed; throws 422 with the reason when not.
async function assertEligible({ profile, candidate, candidates, category, makeupType }) {
  if (category === REMOVAL_CATEGORIES.MAKEUP) {
    if (makeupType === 'first-makeup') return; // always allowed
    const failed = candidates.filter((course) => (course.mandatoryReasons || []).includes('failed')).length;
    if (failed < 1 || failed > 2) {
      throw new AppError(`Second-makeup eligibility requires one or two failed courses; the student has ${failed}.`, 422);
    }
    return;
  }

  const results = await loadCompletedResults(String(profile.user._id));
  const passed = new Map();
  results
    .filter((result) => result.passed)
    .forEach((result) => passed.set(String(result.course._id), Number(result.course.creditHours) || 0));
  const hours = [...passed.values()].reduce((sum, value) => sum + value, 0);
  if (hours > DEFERRAL_HOURS_THRESHOLD) return;

  const subject = subjectOfCode(candidate.code);
  if (subject) {
    const others = (await currentTermCourseCodes(profile)).filter((code) => code !== candidate.code);
    const restricted = others.some((code) => {
      const other = subjectOfCode(code);
      return other && other !== subject && RESTRICTED_SUBJECT_PAIRS.some((pair) => pair.includes(subject) && pair.includes(other));
    });
    if (restricted) return;
  }
  throw new AppError(
    `Deferral is only allowed when the student completed more than ${DEFERRAL_HOURS_THRESHOLD} hours (completed: ${hours}) or would take a restricted CS/Math/Physics pair in the same term (none found).`,
    422,
  );
}

export async function createRemovalRequest(advisorId, studentId, body) {
  if (!OBJECT_ID.test(String(advisorId ?? ''))) throw new AppError('Authentication is required.', 401);
  const input = validateBody(body);
  const profile = await findAdvisingStudent(studentId);

  const { mandatoryCourseCandidates } = await getMandatoryCourseCandidates(String(profile._id));
  const candidate = mandatoryCourseCandidates.find((course) => String(course._id) === input.courseId);
  if (!candidate) throw new AppError('That course is not currently mandatory for this student.', 409);

  if (await RemovalRequest.exists({ student: profile._id, course: candidate._id, status: 'Pending' })) {
    throw new AppError('A pending removal request already exists for this student and course.', 409);
  }

  await assertEligible({ profile, candidate, candidates: mandatoryCourseCandidates, ...input });

  try {
    const created = await RemovalRequest.create({
      student: profile._id,
      course: candidate._id,
      advisor: advisorId,
      category: input.category,
      makeupType: input.makeupType,
      reason: input.reason,
    });
    // Req 52: the Advisor list filters students by their pending request types.
    await StudentProfile.updateOne(
      { _id: profile._id },
      { $addToSet: { pendingRequestTypes: 'Mandatory Course Removal' } },
    );
    let notificationWarning = null;
    try {
      await notifyCoordinatorsOfRequest({
        eventType: COORDINATOR_REQUEST_EVENTS.MANDATORY_REMOVAL_SUBMITTED,
        title: 'Mandatory-course removal request',
        requestType: 'Mandatory-course removal request',
        requestId: created._id,
        studentProfileId: profile._id,
        advisorId,
        link: '/removal-requests',
      });
    } catch (error) {
      console.error('[Req 120] Failed to notify Coordinators about mandatory-course removal:', error);
      notificationWarning = 'The request was saved, but Coordinator notifications could not be sent.';
    }
    return { ...present(created.toObject()), notificationWarning };
  } catch (error) {
    if (error?.code === 11000) {
      throw new AppError('A pending removal request already exists for this student and course.', 409);
    }
    throw error;
  }
}

// The student's removal requests, so the UI can show which courses are Pending.
export async function listRemovalRequests(studentId) {
  const profile = await findAdvisingStudent(studentId);
  const requests = await RemovalRequest.find({ student: profile._id }).sort({ createdAt: -1 }).lean();
  return { requests: requests.map(present) };
}

// --- Reqs 65-69: Coordinator management of mandatory-course removal requests ---

const escapeRegex = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function parseDateBound(raw, endOfDay = false) {
  const value = String(raw ?? '').trim();
  if (!value) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const parsed = new Date(`${value}T${endOfDay ? '23:59:59.999' : '00:00:00.000'}Z`);
    if (Number.isNaN(parsed.getTime())) throw new AppError('Invalid date filter.', 400);
    return parsed;
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) throw new AppError('Invalid date filter.', 400);
  return parsed;
}

function presentDetailed(doc) {
  const studentProfile = doc.student && typeof doc.student === 'object' ? doc.student : null;
  const studentUser =
    studentProfile?.user && typeof studentProfile.user === 'object' ? studentProfile.user : null;
  const course = doc.course && typeof doc.course === 'object' ? doc.course : null;
  const advisor = doc.advisor && typeof doc.advisor === 'object' ? doc.advisor : null;
  const reviewer = doc.reviewedBy && typeof doc.reviewedBy === 'object' ? doc.reviewedBy : null;

  return {
    id: String(doc._id),
    status: doc.status,
    category: doc.category,
    makeupType: doc.makeupType ?? null,
    reason: doc.reason,
    responseNote: doc.responseNote ?? '',
    submissionDate: doc.createdAt,
    createdAt: doc.createdAt,
    reviewedAt: doc.reviewedAt ?? null,
    reviewedBy: reviewer
      ? {
          id: String(reviewer._id),
          fullName: reviewer.fullName ?? '',
          email: reviewer.email ?? '',
        }
      : null,
    student: studentProfile
      ? {
          id: String(studentProfile._id),
          userId: studentUser ? String(studentUser._id) : studentProfile.user ? String(studentProfile.user) : null,
          studentId: studentProfile.studentId ?? '',
          fullName: studentUser?.fullName ?? '',
          email: studentUser?.email ?? '',
          major: studentProfile.major ?? '',
          currentSemester: studentProfile.currentSemester ?? null,
          academicStanding: studentProfile.academicStanding ?? 'Good Standing',
          gpa: studentProfile.gpa ?? null,
        }
      : { id: String(doc.student) },
    course: course
      ? {
          id: String(course._id),
          code: course.code ?? '',
          name: course.name ?? '',
          creditHours: Number(course.creditHours) || 0,
          courseType: course.courseType ?? '',
        }
      : { id: String(doc.course) },
    advisor: advisor
      ? {
          id: String(advisor._id),
          fullName: advisor.fullName ?? '',
          email: advisor.email ?? '',
        }
      : { id: String(doc.advisor) },
  };
}

const populateDetailed = (mongooseQuery) =>
  mongooseQuery
    .populate({
      path: 'student',
      select: 'studentId major currentSemester academicStanding gpa user',
      populate: { path: 'user', select: 'fullName email' },
    })
    .populate('course', 'code name creditHours courseType')
    .populate('advisor', 'fullName email')
    .populate('reviewedBy', 'fullName email');

export async function listAllRemovalRequestsForCoordinator(query = {}) {
  const search = String(query.search ?? query.q ?? '').trim();
  const advisorId = String(query.advisorId ?? '').trim();
  const status = String(query.status ?? '').trim();
  const date = String(query.date ?? '').trim();
  const startDateRaw = String(query.startDate ?? '').trim();
  const endDateRaw = String(query.endDate ?? '').trim();

  const filter = {};

  if (status && status.toLowerCase() !== 'all') {
    if (!REMOVAL_STATUSES.includes(status)) {
      throw new AppError(`status must be one of: ${REMOVAL_STATUSES.join(', ')}.`, 400);
    }
    filter.status = status;
  }

  if (advisorId && advisorId.toLowerCase() !== 'all') {
    if (!OBJECT_ID.test(advisorId)) {
      throw new AppError('advisorId must be a valid ID.', 400);
    }
    filter.advisor = advisorId;
  }

  if (date) {
    const start = parseDateBound(date, false);
    const end = parseDateBound(date, true);
    filter.createdAt = { $gte: start, $lte: end };
  } else if (startDateRaw || endDateRaw) {
    const range = {};
    const start = startDateRaw ? parseDateBound(startDateRaw, false) : null;
    const end = endDateRaw ? parseDateBound(endDateRaw, true) : null;
    if (start && end && start > end) {
      throw new AppError('startDate must be before or equal to endDate.', 400);
    }
    if (start) range.$gte = start;
    if (end) range.$lte = end;
    filter.createdAt = range;
  }

  if (search) {
    const regex = new RegExp(escapeRegex(search), 'i');
    const [matchingStudents, matchingCourses, matchingAdvisors] = await Promise.all([
      StudentProfile.find({ studentId: regex }).select('_id').lean(),
      Course.find({ $or: [{ code: regex }, { codeKey: regex }] }).select('_id').lean(),
      User.find({ $or: [{ fullName: regex }, { email: regex }] }).select('_id').lean(),
    ]);

    filter.$or = [
      { student: { $in: matchingStudents.map((item) => item._id) } },
      { course: { $in: matchingCourses.map((item) => item._id) } },
      { advisor: { $in: matchingAdvisors.map((item) => item._id) } },
    ];
  }

  const [docs, staffAdvisors, requestingAdvisorIds] = await Promise.all([
    populateDetailed(RemovalRequest.find(filter).sort({ createdAt: -1, _id: -1 })).lean(),
    User.find({ role: ROLES.ADVISOR }).select('fullName email').sort({ fullName: 1 }).lean(),
    RemovalRequest.distinct('advisor'),
  ]);

  const advisorMap = new Map();
  for (const adv of staffAdvisors) {
    advisorMap.set(String(adv._id), {
      id: String(adv._id),
      fullName: adv.fullName ?? '',
      email: adv.email ?? '',
    });
  }
  const missingAdvisorIds = requestingAdvisorIds.map(String).filter((id) => !advisorMap.has(id));
  if (missingAdvisorIds.length) {
    const extras = await User.find({ _id: { $in: missingAdvisorIds } }).select('fullName email').lean();
    for (const adv of extras) {
      advisorMap.set(String(adv._id), {
        id: String(adv._id),
        fullName: adv.fullName ?? '',
        email: adv.email ?? '',
      });
    }
  }

  const advisors = [...advisorMap.values()].sort((a, b) => a.fullName.localeCompare(b.fullName));

  return {
    requests: docs.map(presentDetailed),
    total: docs.length,
    filterOptions: {
      advisors,
      statuses: [...REMOVAL_STATUSES],
    },
  };
}

export async function getRemovalRequestDetailsForCoordinator(requestId) {
  if (!OBJECT_ID.test(String(requestId ?? ''))) {
    throw new AppError('Invalid removal request ID.', 400);
  }
  const doc = await populateDetailed(RemovalRequest.findById(requestId)).lean();
  if (!doc) {
    throw new AppError('Mandatory-course removal request not found.', 404);
  }
  return { request: presentDetailed(doc) };
}

async function releaseRemovedEntrySeats(offeringId, slotIds) {
  for (const slotId of slotIds || []) {
    await CourseOffering.updateOne(
      { _id: offeringId, slots: { $elemMatch: { _id: slotId, assignedStudentsCount: { $gt: 0 } } } },
      { $inc: { 'slots.$.assignedStudentsCount': -1 } },
    );
  }
}

async function removeCourseFromUnprocessedDrafts(studentProfileId, courseId, courseCode) {
  const offerings = await CourseOffering.find({ course: courseId }).select('_id').lean();
  const offeringIds = new Set(offerings.map((item) => String(item._id)));

  // Any Schedule whose status is not 'processed' is unprocessed (e.g. 'draft', 'ready_for_student_review').
  const schedules = await Schedule.find({ student: studentProfileId, status: { $ne: 'processed' } });
  let draftSchedulesUpdated = 0;

  for (const schedule of schedules) {
    const removedEntries = (schedule.entries || []).filter(
      (entry) =>
        (entry.courseOffering && offeringIds.has(String(entry.courseOffering))) ||
        (entry.course && String(entry.course) === String(courseId)),
    );
    const hadInMandatoryList = (schedule.mandatoryCourses || []).some((id) => String(id) === String(courseId));

    if (removedEntries.length === 0 && !hadInMandatoryList) continue;

    for (const entry of removedEntries) {
      if (entry.courseOffering && entry.assignedSlots?.length) {
        await releaseRemovedEntrySeats(entry.courseOffering, entry.assignedSlots);
      }
    }

    schedule.entries = (schedule.entries || []).filter(
      (entry) =>
        !(entry.courseOffering && offeringIds.has(String(entry.courseOffering))) &&
        !(entry.course && String(entry.course) === String(courseId)),
    );
    schedule.mandatoryCourses = (schedule.mandatoryCourses || []).filter((id) => String(id) !== String(courseId));
    schedule.selectedCreditHours = await computeScheduleSelectedHours(schedule.toObject());
    await schedule.save();
    draftSchedulesUpdated += 1;
  }

  // Also keep unprocessed StudentSchedule copies in sync if present.
  if (courseCode) {
    const normalizedCode = String(courseCode).trim().toUpperCase();
    const studentSchedules = await StudentSchedule.find({
      studentProfile: studentProfileId,
      status: { $ne: 'Processed' },
    });
    for (const copy of studentSchedules) {
      const beforeCount = (copy.courses || []).length;
      copy.courses = (copy.courses || []).filter(
        (c) => String(c.courseCode || '').trim().toUpperCase() !== normalizedCode,
      );
      if (copy.courses.length !== beforeCount) {
        await copy.save();
      }
    }
  }

  return draftSchedulesUpdated;
}

async function reviewRemovalRequest(requestId, coordinatorId, decision, body) {
  if (!OBJECT_ID.test(String(requestId ?? ''))) {
    throw new AppError('Invalid removal request ID.', 400);
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new AppError('Request body must be a JSON object.', 400);
  }
  const responseNote = typeof body.responseNote === 'string' ? body.responseNote.trim() : '';
  if (!responseNote) {
    throw new AppError('A response note is required.', 400);
  }
  if (responseNote.length > RESPONSE_NOTE_MAX_LENGTH) {
    throw new AppError(`The response note must be at most ${RESPONSE_NOTE_MAX_LENGTH} characters.`, 400);
  }

  const existing = await RemovalRequest.findById(requestId).lean();
  if (!existing) {
    throw new AppError('Mandatory-course removal request not found.', 404);
  }
  if (existing.status !== 'Pending') {
    throw new AppError(
      `Cannot ${decision === 'Approved' ? 'approve' : 'reject'} this request because it is already ${existing.status}.`,
      409,
    );
  }

  const reviewedBy = OBJECT_ID.test(String(coordinatorId ?? '')) ? coordinatorId : null;
  const reviewedAt = new Date();

  const updated = await RemovalRequest.findOneAndUpdate(
    { _id: requestId, status: 'Pending' },
    { $set: { status: decision, responseNote, reviewedBy, reviewedAt } },
    { new: true },
  ).lean();

  if (!updated) {
    throw new AppError('This removal request was already reviewed by someone else.', 409);
  }

  let draftSchedulesUpdated = 0;
  if (decision === 'Approved') {
    await StudentProfile.updateOne(
      { _id: updated.student },
      { $addToSet: { approvedMandatoryCourseRemovals: updated.course } },
    );
    const courseDoc = await Course.findById(updated.course).select('code').lean();
    draftSchedulesUpdated = await removeCourseFromUnprocessedDrafts(
      updated.student,
      updated.course,
      courseDoc?.code,
    );
  }

  const stillPending = await RemovalRequest.exists({ student: updated.student, status: 'Pending' });
  if (!stillPending) {
    await StudentProfile.updateOne(
      { _id: updated.student },
      { $pull: { pendingRequestTypes: 'Mandatory Course Removal' } },
    );
  }

  const { request } = await getRemovalRequestDetailsForCoordinator(String(updated._id));
  return { request, draftSchedulesUpdated };
}

export function approveRemovalRequest(requestId, coordinatorId, body) {
  return reviewRemovalRequest(requestId, coordinatorId, 'Approved', body);
}

export function rejectRemovalRequest(requestId, coordinatorId, body) {
  return reviewRemovalRequest(requestId, coordinatorId, 'Rejected', body);
}
