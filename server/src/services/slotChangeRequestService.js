import mongoose from 'mongoose';
import AcademicTerm from '../models/AcademicTerm.js';
import SlotChangeRequest from '../models/SlotChangeRequest.js';
import StudentProfile from '../models/StudentProfile.js';
import StudentSchedule from '../models/StudentSchedule.js';
import User from '../models/User.js';
import { ROLES } from '../constants/roles.js';
import { PENDING_REQUEST_TYPE, SLOT_CHANGE_STATUS } from '../constants/slotChange.js';
import { AppError } from '../utils/AppError.js';
import { assertSlotChangeRequestsOpen } from './scheduleWorkflowService.js';
import { notifyCurrentAdvisorOfSlotChange } from './notificationEventService.js';
import { recordWorkflowAction } from './workflowStatusService.js';

/**
 * Requirements 40-43: slot-change requests on an advising student's completed schedule.
 * A request may be created only while the schedule is Ready for Student Review (Req 40
 * gate = Req 80's flag, enforced by assertSlotChangeRequestsOpen) and before the term's
 * advising deadline. The student never edits the slot themselves (Req 41 lists the
 * status and the Advisor/Coordinator response; Req 42 withdraws a Pending request;
 * Req 43 lists requests for the assigned Advisor or every advising student for the
 * Coordinator).
 */

const conflict = (message, data) => Object.assign(new AppError(message, 409), { data });

/** Req 6 workflow steps tolerate out-of-order records (409). */
async function tryRecordAction(profileId, action, term, actor) {
  try {
    await recordWorkflowAction(profileId, action, { term: term || null, actor: actor || null });
  } catch (error) {
    if (!(error instanceof AppError) || error.statusCode !== 409) throw error;
  }
}

/** Req 119: notifications never block the slot-change request itself. */
async function notifyAdvisorSafely(details) {
  try {
    await notifyCurrentAdvisorOfSlotChange(details);
  } catch (error) {
    console.error('[Req 119] Failed to notify the advisor about a slot-change request:', error.message);
  }
}

const responseOf = (request) => {
  if (request.response?.respondedAt) return request.response;
  if (!request.respondedAt) return null;
  return {
    note: request.responseNote,
    approvedSlot: request.replacementSlot,
    respondedAt: request.respondedAt,
    respondedBy: request.responder,
  };
};

const presentResponse = (response) =>
  response
    ? {
        note: response.note ?? null,
        approvedSlot: response.approvedSlot ?? null,
        respondedAt: response.respondedAt,
        respondedBy: response.respondedBy
          ? {
              id: String(response.respondedBy._id ?? response.respondedBy),
              fullName: response.respondedBy.fullName ?? null,
              role: response.respondedBy.role ?? null,
            }
          : null,
      }
    : null;

const present = (request) => ({
  id: String(request._id),
  status: request.status,
  courseCode: request.courseCode,
  courseName: request.courseName ?? null,
  componentType: request.componentType,
  currentSlot: request.currentSlot,
  preferenceNote: request.preferenceNote ?? null,
  submittedAt: request.createdAt,
  withdrawnAt: request.withdrawnAt ?? null,
  response: presentResponse(responseOf(request)),
});

/** The advising student's student-facing copy of the schedule that is Ready for Student Review. */
async function loadReviewableCopy(profileId, termId) {
  const copy = await StudentSchedule.findOne({
    studentProfile: profileId,
    termId,
    status: 'Ready for Student Review',
  })
    .sort({ updatedAt: -1 })
    .lean();
  if (!copy) {
    throw conflict('Slot changes can be requested only while your schedule is Ready for Student Review.');
  }
  return copy;
}

/**
 * Req 40 - request a change to one assigned lecture/tutorial/lab slot of the
 * student's completed (not yet processed) schedule, with an optional preference note.
 */
export async function createSlotChangeRequest(studentId, payload) {
  const courseCode = String(payload?.courseCode ?? '').trim().toUpperCase();
  const componentType = String(payload?.componentType ?? '').trim().toLowerCase();
  const day = String(payload?.currentSlot?.day ?? '').trim();
  const startTime = String(payload?.currentSlot?.startTime ?? '').trim();
  const endTime = String(payload?.currentSlot?.endTime ?? '').trim();
  const preferenceNote =
    payload?.preferenceNote === undefined || payload?.preferenceNote === null || String(payload.preferenceNote).trim() === ''
      ? null
      : String(payload.preferenceNote).trim();

  if (!courseCode || !componentType || !day || !startTime || !endTime) {
    throw new AppError('Course code, component type and the current slot (day, start and end time) are required.', 400);
  }
  if (!['lecture', 'tutorial', 'lab'].includes(componentType)) {
    throw new AppError('Component type must be lecture, tutorial or lab.', 400);
  }

  const profile = await StudentProfile.findOne({ user: studentId }).lean();
  if (!profile) throw new AppError('Student profile not found.', 404);

  const workflowSchedule = await assertSlotChangeRequestsOpen(profile._id);
  const copy = await loadReviewableCopy(profile._id, workflowSchedule.term);

  const term = await AcademicTerm.findById(workflowSchedule.term).lean();
  const advisingDeadline = term?.dates?.advisingDeadline ? new Date(term.dates.advisingDeadline) : null;
  if (advisingDeadline && new Date() > advisingDeadline) {
    throw conflict('The advising deadline for this term has passed; slot changes can no longer be requested.');
  }

  const course = (copy.courses || []).find(
    (item) => String(item.courseCode ?? '').trim().toUpperCase() === courseCode,
  );
  if (!course) throw new AppError(`Course ${courseCode} is not in your schedule.`, 400);

  const slot = (course.slots || []).find(
    (item) =>
      String(item.type).toLowerCase() === componentType &&
      String(item.day) === day &&
      String(item.startTime) === startTime &&
      String(item.endTime) === endTime,
  );
  if (!slot) {
    throw new AppError('The selected slot does not match one assigned to this course in your schedule.', 400);
  }

  const duplicate = await SlotChangeRequest.findOne({
    studentProfile: profile._id,
    status: SLOT_CHANGE_STATUS.PENDING,
    courseCode,
    componentType,
    'currentSlot.day': day,
    'currentSlot.startTime': startTime,
    'currentSlot.endTime': endTime,
  }).lean();
  if (duplicate) {
    throw conflict('You already have a pending request for this slot.');
  }

  const created = await SlotChangeRequest.create({
    student: studentId,
    studentProfile: profile._id,
    schedule: workflowSchedule._id,
    term: workflowSchedule.term,
    courseCode,
    courseName: course.courseName,
    componentType,
    currentSlot: {
      type: slot.type,
      groupNumber: slot.groupNumber ?? null,
      day: slot.day,
      startTime: slot.startTime,
      endTime: slot.endTime,
      room: slot.room ?? null,
      instructor: slot.instructor ?? null,
    },
    preferenceNote,
  });

  await StudentProfile.updateOne(
    { _id: profile._id },
    { $addToSet: { pendingRequestTypes: PENDING_REQUEST_TYPE } },
  );
  await tryRecordAction(profile._id, 'change_requested', workflowSchedule.term, studentId);

  await notifyAdvisorSafely({ studentProfileId: profile._id, requestId: created._id, action: 'submitted' });

  return present(created.toObject());
}

/** Req 41 - the advising student's own slot-change requests, statuses and responses. */
export async function listMySlotChangeRequests(studentId) {
  const requests = await SlotChangeRequest.find({ student: studentId })
    .sort({ createdAt: -1 })
    .populate('response.respondedBy', 'fullName role')
    .populate('responder', 'fullName role')
    .lean();
  return requests.map((request) => present(request));
}

/** Req 42 - withdraw an own Pending request; Approved/Rejected/Withdrawn stay final. */
export async function withdrawSlotChangeRequest(studentId, requestId) {
  if (!mongoose.isObjectIdOrHexString(requestId)) throw new AppError('Invalid request id.', 400);

  const request = await SlotChangeRequest.findById(requestId).lean();
  if (!request || String(request.student) !== String(studentId)) {
    throw new AppError('Slot-change request not found.', 404);
  }
  if (request.status !== SLOT_CHANGE_STATUS.PENDING) {
    throw conflict(`A ${request.status.toLowerCase()} slot-change request cannot be withdrawn.`);
  }

  const updated = await SlotChangeRequest.findOneAndUpdate(
    { _id: requestId, status: SLOT_CHANGE_STATUS.PENDING },
    { $set: { status: SLOT_CHANGE_STATUS.WITHDRAWN, withdrawnAt: new Date() } },
    { new: true },
  ).lean();
  if (!updated) throw conflict('This request was already answered or withdrawn.');

  const stillPending = await SlotChangeRequest.countDocuments({
    studentProfile: request.studentProfile,
    status: SLOT_CHANGE_STATUS.PENDING,
  });
  if (stillPending === 0) {
    await StudentProfile.updateOne(
      { _id: request.studentProfile },
      { $pull: { pendingRequestTypes: PENDING_REQUEST_TYPE } },
    );
    await tryRecordAction(request.studentProfile, 'draft_ready_for_review', request.term, studentId);
  }

  await notifyAdvisorSafely({
    studentProfileId: request.studentProfile,
    requestId: updated._id,
    action: 'withdrawn',
  });

  return present(updated);
}

/**
 * Req 43 - staff view of advising-student slot-change requests.
 * An Advisor sees requests from their assigned advising students; a Coordinator sees
 * every advising-student request.
 */
export async function listSlotChangeRequestsForStaff(viewer) {
  const viewerId = viewer.id || viewer._id;
  const advisingUsers = await User.find({ role: ROLES.ADVISING_STUDENT }).distinct('_id');
  const filter = { student: { $in: advisingUsers } };
  if (viewer.role === ROLES.ADVISOR) {
    filter.studentProfile = { $in: await StudentProfile.distinct('_id', { advisor: viewerId }) };
  }

  const requests = await SlotChangeRequest.find(filter)
    .sort({ createdAt: -1 })
    .populate('student', 'fullName email')
    .populate({ path: 'studentProfile', select: 'studentId major advisor', populate: { path: 'advisor', select: 'fullName' } })
    .populate('response.respondedBy', 'fullName role')
    .populate('responder', 'fullName role')
    .lean();

  return requests.map((request) => ({
    ...present(request),
    student: {
      id: String(request.student?._id ?? request.student ?? ''),
      fullName: request.student?.fullName ?? null,
      email: request.student?.email ?? null,
      studentId: request.studentProfile?.studentId ?? null,
      major: request.studentProfile?.major ?? null,
      advisor: request.studentProfile?.advisor?._id ? String(request.studentProfile.advisor._id) : null,
      advisorName: request.studentProfile?.advisor?.fullName ?? null,
    },
  }));
}