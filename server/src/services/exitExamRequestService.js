// Requirements 108-109: exit-exam requests.
// An Advisor requests an exit exam for an advising student who has exactly one
// remaining failed course that cannot be repeated before graduation; the
// Coordinator approves or rejects with a response note.
import ExitExamRequest from '../models/ExitExamRequest.js';
import StudentProfile from '../models/StudentProfile.js';
import User from '../models/User.js';
import { ROLES } from '../constants/roles.js';
import { NOTIFICATION_EVENT_TYPES } from '../constants/notificationEvents.js';
import { AppError } from '../utils/AppError.js';
import {
  EXIT_EXAM_STATUSES,
  PENDING_TYPE_EXIT_EXAM,
  REASON_MAX_LENGTH,
  RESPONSE_NOTE_MAX_LENGTH,
} from '../constants/graduation.js';
import { computeGraduationStatus } from './graduationRulesService.js';
import { findAdvisingStudent } from './graduationPlanService.js';
import { safeDispatchNotification } from './notificationService.js';
import { COORDINATOR_REQUEST_EVENTS, notifyCoordinatorsOfRequest } from './coordinatorNotificationService.js';

const OBJECT_ID = /^[0-9a-fA-F]{24}$/;

const present = (doc) => {
  const profile = typeof doc.student === 'object' && doc.student ? doc.student : null;
  const course = typeof doc.course === 'object' && doc.course ? doc.course : null;
  const advisor = typeof doc.advisor === 'object' && doc.advisor ? doc.advisor : null;
  const reviewer = typeof doc.reviewedBy === 'object' && doc.reviewedBy ? doc.reviewedBy : null;
  const base = {
    id: String(doc._id),
    status: doc.status,
    reason: doc.reason,
    responseNote: doc.responseNote ?? '',
    createdAt: doc.createdAt,
    submittedAt: doc.createdAt,
    reviewedAt: doc.reviewedAt ?? null,
    student: profile
      ? {
          id: String(profile._id),
          studentId: profile.studentId ?? '',
          fullName: profile.user?.fullName ?? '',
          email: profile.user?.email ?? '',
          major: profile.major ?? '',
        }
      : { id: String(doc.student) },
    course: course
      ? {
          id: String(course._id),
          code: course.code ?? '',
          name: course.name ?? '',
          creditHours: Number(course.creditHours) || 0,
        }
      : { id: String(doc.course) },
    advisor: advisor
      ? { id: String(advisor._id), fullName: advisor.fullName ?? '', email: advisor.email ?? '' }
      : { id: String(doc.advisor) },
  };
  if (reviewer) base.reviewedBy = { id: String(reviewer._id), fullName: reviewer.fullName ?? '', email: reviewer.email ?? '' };
  return base;
};

const populateRequest = (query) =>
  query
    .populate({ path: 'student', select: 'studentId major user', populate: { path: 'user', select: 'fullName email' } })
    .populate('course', 'code name creditHours')
    .populate('advisor', 'fullName email')
    .populate('reviewedBy', 'fullName email');

// --- Req 108: Advisor requests an exit exam ---
export async function createExitExamRequest(advisorId, studentIdRef, body) {
  const courseId = String(body?.courseId ?? '').trim();
  if (!OBJECT_ID.test(courseId)) throw new AppError('A valid courseId is required.', 400);
  const reason = typeof body?.reason === 'string' ? body.reason.trim() : '';
  if (!reason) throw new AppError('A reason explaining why the course cannot be repeated is required.', 400);
  if (reason.length > REASON_MAX_LENGTH) {
    throw new AppError(`The reason must be at most ${REASON_MAX_LENGTH} characters.`, 400);
  }

  const profile = await findAdvisingStudent(studentIdRef);
  const status = await computeGraduationStatus(profile);

  // Req 108: exactly one remaining failed course, and the request must target it.
  if (status.failedRemaining.length !== 1) {
    throw new AppError(
      `An exit exam can only be requested when the student has exactly one remaining failed course (currently ${status.failedRemaining.length}).`,
      422,
    );
  }
  const [failedCourse] = status.failedRemaining;
  if (String(failedCourse._id) !== courseId) {
    throw new AppError(`The only remaining failed course is ${failedCourse.code}; the request must target it.`, 422);
  }

  if (await ExitExamRequest.exists({ student: profile._id, course: courseId, status: 'Pending' })) {
    throw new AppError('A pending exit-exam request already exists for this student and course.', 409);
  }

  let created;
  try {
    created = await ExitExamRequest.create({
      student: profile._id,
      course: courseId,
      advisor: advisorId,
      reason,
    });
  } catch (error) {
    if (error?.code === 11000) {
      throw new AppError('A pending exit-exam request already exists for this student and course.', 409);
    }
    throw error;
  }

  await StudentProfile.updateOne(
    { _id: profile._id },
    { $addToSet: { pendingRequestTypes: PENDING_TYPE_EXIT_EXAM } },
  );

  // Req 120: an exit-exam request requires a Coordinator decision, so notify active Coordinators.
  let notificationWarning = null;
  try {
    await notifyCoordinatorsOfRequest({
      eventType: COORDINATOR_REQUEST_EVENTS.EXIT_EXAM_SUBMITTED,
      title: 'Exit-exam request',
      requestType: 'Exit-exam request',
      requestId: created._id,
      studentProfileId: profile._id,
      advisorId,
      link: `/exit-exams?requestId=${encodeURIComponent(String(created._id))}`,
    });
  } catch (error) {
    console.error('[Req 120] Failed to notify Coordinators about exit-exam request:', error);
    notificationWarning = 'The request was saved, but Coordinator notifications could not be sent.';
  }

  const detailed = await populateRequest(ExitExamRequest.findById(created._id)).lean();
  return { request: present(detailed), notificationWarning };
}

// The Advisor's own requests (statuses are tracked here until the Coordinator decides).
export async function listMyExitExamRequests(advisorId) {
  const docs = await populateRequest(
    ExitExamRequest.find({ advisor: advisorId }).sort({ createdAt: -1, _id: -1 }),
  ).lean();
  return { requests: docs.map((doc) => present(doc)) };
}

// --- Req 109 (viewing side): Coordinator lists and reviews requests ---
export async function listAllExitExamRequestsForCoordinator(query = {}) {
  const status = String(query.status ?? '').trim();
  const filter = {};
  if (status && status.toLowerCase() !== 'all') {
    if (!EXIT_EXAM_STATUSES.includes(status)) {
      throw new AppError(`status must be one of: ${EXIT_EXAM_STATUSES.join(', ')}.`, 400);
    }
    filter.status = status;
  }
  const docs = await populateRequest(
    ExitExamRequest.find(filter).sort({ createdAt: -1, _id: -1 }),
  ).lean();
  const advisors = await User.find({ role: ROLES.ADVISOR }).select('fullName email').sort({ fullName: 1 }).lean();
  return {
    requests: docs.map((doc) => present(doc)),
    total: docs.length,
    filterOptions: {
      statuses: [...EXIT_EXAM_STATUSES],
      advisors: advisors.map((a) => ({ id: String(a._id), fullName: a.fullName ?? '', email: a.email ?? '' })),
    },
  };
}

async function review(requestId, coordinatorId, decision, body) {
  if (!OBJECT_ID.test(String(requestId ?? ''))) throw new AppError('Invalid exit-exam request ID.', 400);
  const note = typeof body?.responseNote === 'string' ? body.responseNote.trim() : '';
  // Req 109: the decision must always come with a response note.
  if (!note) throw new AppError('A response note is required for this decision.', 400);
  if (note.length > RESPONSE_NOTE_MAX_LENGTH) {
    throw new AppError(`The response note must be at most ${RESPONSE_NOTE_MAX_LENGTH} characters.`, 400);
  }

  const doc = await ExitExamRequest.findById(requestId).lean();
  if (!doc) throw new AppError('Exit-exam request not found.', 404);
  if (doc.status !== 'Pending') throw new AppError('This exit-exam request was already decided.', 409);

  // Compare-and-set so two Coordinators deciding at once cannot both succeed (or both notify).
  const decided = await ExitExamRequest.updateOne(
    { _id: requestId, status: 'Pending' },
    { $set: { status: decision, responseNote: note, reviewedBy: coordinatorId, reviewedAt: new Date() } },
  );
  if (decided.modifiedCount === 0) throw new AppError('This exit-exam request was already decided.', 409);
  await StudentProfile.updateOne(
    { _id: doc.student },
    { $pull: { pendingRequestTypes: PENDING_TYPE_EXIT_EXAM } },
  );
  const updated = await populateRequest(ExitExamRequest.findById(requestId)).lean();
  await safeDispatchNotification({
    eventType:
      decision === 'Approved'
        ? NOTIFICATION_EVENT_TYPES.EXIT_EXAM_APPROVED
        : NOTIFICATION_EVENT_TYPES.EXIT_EXAM_REJECTED,
    recipientId: updated.student?.user?._id,
    resourceId: updated._id,
  });
  return { request: present(updated) };
}

export const approveExitExamRequest = (requestId, coordinatorId, body) =>
  review(requestId, coordinatorId, 'Approved', body);

export const rejectExitExamRequest = (requestId, coordinatorId, body) =>
  review(requestId, coordinatorId, 'Rejected', body);