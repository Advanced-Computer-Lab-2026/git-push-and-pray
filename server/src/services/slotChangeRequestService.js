import mongoose from 'mongoose';
import AcademicTerm from '../models/AcademicTerm.js';
import Course from '../models/Course.js';
import CourseOffering from '../models/CourseOffering.js';
import Schedule from '../models/Schedule.js';
import SlotChangeRequest from '../models/SlotChangeRequest.js';
import StudentProfile from '../models/StudentProfile.js';
import StudentSchedule from '../models/StudentSchedule.js';
import User from '../models/User.js';
import { ROLES } from '../constants/roles.js';
import { NOTIFICATION_EVENT_TYPES } from '../constants/notificationEvents.js';
import {
  PENDING_REQUEST_TYPE,
  SLOT_CHANGE_NOTE_MAX_LENGTH,
  SLOT_CHANGE_STATUS,
  SLOT_CHANGE_STATUSES,
} from '../constants/slotChange.js';
import { AppError } from '../utils/AppError.js';
import { escapeRegex } from '../utils/validation.js';
import { assertSlotChangeRequestsOpen } from './scheduleWorkflowService.js';
import { notifyCurrentAdvisorOfSlotChange } from './notificationEventService.js';
import { safeDispatchNotification } from './notificationService.js';
import { recordWorkflowAction } from './workflowStatusService.js';

/**
 * Requirements 40-48: slot-change requests on an advising student's completed schedule.
 * - Req 40: Advising student requests a slot change while schedule is Ready for Student Review and before advising deadline.
 * - Req 41: Advising student views their slot-change requests, statuses, and Advisor/Coordinator response (including approved replacement slot).
 * - Req 42: Advising student withdraws a Pending slot-change request.
 * - Req 43: Advisor views requests from assigned advising students; Coordinator views all advising-student requests.
 * - Req 44: Advisor / Coordinator searches slot-change requests by student ID, student name, or course code.
 * - Req 45: Advisor / Coordinator filters slot-change requests by request status, Advisor, course, and submission date.
 * - Req 46: Advisor / Coordinator views and selects a slot-change request from search/filter results to open its details.
 * - Req 47: Advisor / Coordinator compares the student's current slot with available alternatives, remaining seats, and timetable clashes.
 * - Req 48: Advisor / Coordinator approves (selecting the exact replacement slot, revalidating capacity & clashes, atomically updating schedule and both slot capacities) or rejects with an optional response note.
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
  response: request.response?.respondedAt
    ? {
        note: request.response.note ?? null,
        approvedSlot: request.response.approvedSlot ?? null,
        respondedAt: request.response.respondedAt,
        respondedBy: request.response.respondedBy
          ? {
              id: String(request.response.respondedBy._id ?? request.response.respondedBy),
              fullName: request.response.respondedBy.fullName ?? null,
              role: request.response.respondedBy.role ?? null,
            }
          : null,
      }
    : null,
});

function presentStaffRequest(request) {
  return {
    ...present(request),
    student: {
      id: String(request.student?._id ?? request.student ?? ''),
      fullName: request.student?.fullName ?? null,
      email: request.student?.email ?? null,
      studentId: request.studentProfile?.studentId ?? null,
      major: request.studentProfile?.major ?? null,
      currentSemester: request.studentProfile?.currentSemester ?? null,
      advisor: request.studentProfile?.advisor?._id ? String(request.studentProfile.advisor._id) : null,
      advisorName: request.studentProfile?.advisor?.fullName ?? null,
      advisorEmail: request.studentProfile?.advisor?.email ?? null,
    },
  };
}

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

function parseDateBound(raw, fieldName, endOfDay = false) {
  const value = String(raw ?? '').trim();
  if (!value) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const parsed = new Date(`${value}T${endOfDay ? '23:59:59.999' : '00:00:00.000'}Z`);
    if (Number.isNaN(parsed.getTime())) throw new AppError(`Invalid ${fieldName} date filter.`, 400);
    return parsed;
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) throw new AppError(`Invalid ${fieldName} date filter.`, 400);
  return parsed;
}

/**
 * Reqs 43, 44, 45 - staff view, search, and filter of advising-student slot-change requests.
 * - Req 43: An Advisor sees requests from their assigned advising students; a Coordinator sees all.
 * - Req 44: Search using a student ID, student name, or course code (`search` or `q`).
 * - Req 45: Filter by request status (`status`), Advisor (`advisorId`), course (`courseCode` / `course`), and submission date (`date`, `from`/`startDate`, `to`/`endDate`).
 */
export async function listSlotChangeRequestsForStaff(viewer, query = {}) {
  const viewerId = viewer.id || viewer._id;
  const advisingUsers = await User.find({ role: ROLES.ADVISING_STUDENT }).distinct('_id');
  const filter = { student: { $in: advisingUsers } };

  if (viewer.role === ROLES.ADVISOR) {
    filter.studentProfile = { $in: await StudentProfile.distinct('_id', { advisor: viewerId }) };
  } else {
    const advisorId = String(query.advisorId ?? query.advisor ?? '').trim();
    if (advisorId && advisorId.toLowerCase() !== 'all') {
      if (!mongoose.isObjectIdOrHexString(advisorId)) {
        throw new AppError('Invalid advisorId filter.', 400);
      }
      filter.studentProfile = {
        $in: await StudentProfile.distinct('_id', { advisor: new mongoose.Types.ObjectId(advisorId) }),
      };
    }
  }

  const status = String(query.status ?? '').trim();
  if (status && status.toLowerCase() !== 'all') {
    if (!SLOT_CHANGE_STATUSES.includes(status)) {
      throw new AppError(`status must be one of: ${SLOT_CHANGE_STATUSES.join(', ')}.`, 400);
    }
    filter.status = status;
  }

  const courseCodeFilter = String(query.courseCode ?? query.course ?? '').trim();
  if (courseCodeFilter && courseCodeFilter.toLowerCase() !== 'all') {
    filter.courseCode = new RegExp(`^${escapeRegex(courseCodeFilter)}$`, 'i');
  }

  const singleDate = String(query.date ?? '').trim();
  const fromRaw = String(query.from ?? query.startDate ?? '').trim();
  const toRaw = String(query.to ?? query.endDate ?? '').trim();
  if (singleDate) {
    const start = parseDateBound(singleDate, 'date', false);
    const end = parseDateBound(singleDate, 'date', true);
    filter.createdAt = { $gte: start, $lte: end };
  } else if (fromRaw || toRaw) {
    const start = fromRaw ? parseDateBound(fromRaw, 'from', false) : null;
    const end = toRaw ? parseDateBound(toRaw, 'to', true) : null;
    if (start && end && start > end) {
      throw new AppError('Start date must be on or before end date.', 400);
    }
    filter.createdAt = {
      ...(start ? { $gte: start } : {}),
      ...(end ? { $lte: end } : {}),
    };
  }

  const search = String(query.search ?? query.q ?? '').trim();
  if (search) {
    const regex = new RegExp(escapeRegex(search), 'i');
    const [matchingProfiles, matchingUsers] = await Promise.all([
      StudentProfile.find({ studentId: regex }).select('_id').lean(),
      User.find({ role: ROLES.ADVISING_STUDENT, fullName: regex }).select('_id').lean(),
    ]);
    filter.$or = [
      { courseCode: regex },
      { courseName: regex },
      ...(matchingProfiles.length ? [{ studentProfile: { $in: matchingProfiles.map((p) => p._id) } }] : []),
      ...(matchingUsers.length ? [{ student: { $in: matchingUsers.map((u) => u._id) } }] : []),
    ];
  }

  const requests = await SlotChangeRequest.find(filter)
    .sort({ createdAt: -1 })
    .populate('student', 'fullName email')
    .populate({
      path: 'studentProfile',
      select: 'studentId major currentSemester advisor',
      populate: { path: 'advisor', select: 'fullName email' },
    })
    .populate('response.respondedBy', 'fullName role')
    .lean();

  return requests.map(presentStaffRequest);
}

async function loadScopedRequestForStaff(viewer, requestId) {
  if (!mongoose.isObjectIdOrHexString(requestId)) {
    throw new AppError('Invalid slot-change request ID.', 400);
  }
  const request = await SlotChangeRequest.findById(requestId)
    .populate('student', 'fullName email')
    .populate({
      path: 'studentProfile',
      select: 'studentId major currentSemester advisor',
      populate: { path: 'advisor', select: 'fullName email' },
    })
    .populate('response.respondedBy', 'fullName role')
    .lean();

  if (!request) {
    throw new AppError('Slot-change request not found.', 404);
  }

  const viewerId = String(viewer.id || viewer._id || '');
  if (viewer.role === ROLES.ADVISOR) {
    const assignedAdvisorId = String(
      request.studentProfile?.advisor?._id ?? request.studentProfile?.advisor ?? '',
    );
    if (assignedAdvisorId !== viewerId) {
      throw new AppError('You may only view or decide slot-change requests for your assigned advising students.', 403);
    }
  }

  return request;
}

/**
 * Req 46 - view and select an advising-student slot-change request to open its details.
 */
export async function getSlotChangeRequestDetailsForStaff(viewer, requestId) {
  const request = await loadScopedRequestForStaff(viewer, requestId);
  return presentStaffRequest(request);
}

function toMinutes(value) {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(value || '').trim());
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

function slotsOverlap(first, second) {
  if (!first?.day || !second?.day || first.day !== second.day) return false;
  const firstStart = toMinutes(first.startTime);
  const firstEnd = toMinutes(first.endTime);
  const secondStart = toMinutes(second.startTime);
  const secondEnd = toMinutes(second.endTime);
  if ([firstStart, firstEnd, secondStart, secondEnd].some((v) => v === null)) return false;
  return firstStart < secondEnd && secondStart < firstEnd;
}

function isSameSlot(first, second) {
  if (!first || !second) return false;
  const groupMatch =
    !first.groupNumber ||
    !second.groupNumber ||
    String(first.groupNumber).trim().toUpperCase() === String(second.groupNumber).trim().toUpperCase();
  return (
    groupMatch &&
    String(first.day) === String(second.day) &&
    String(first.startTime) === String(second.startTime) &&
    String(first.endTime) === String(second.endTime)
  );
}

async function resolveCourseOfferingForRequest(request) {
  const normalizedCode = String(request.courseCode || '').trim().toUpperCase();
  let offering = null;

  if (request.schedule) {
    const schedule = await Schedule.findById(request.schedule).lean();
    if (schedule?.entries?.length) {
      const offeringIds = schedule.entries.map((e) => e.courseOffering).filter(Boolean);
      const offerings = await CourseOffering.find({ _id: { $in: offeringIds } })
        .populate('course', 'code name')
        .populate('instructors', 'fullName')
        .lean();
      offering = offerings.find(
        (o) => String(o.course?.code || '').trim().toUpperCase() === normalizedCode,
      );
    }
  }

  if (!offering) {
    const courseDoc = await Course.findOne({
      $or: [{ code: normalizedCode }, { codeKey: normalizedCode.toLowerCase() }],
    })
      .select('_id code name')
      .lean();

    if (courseDoc) {
      offering =
        (request.term
          ? await CourseOffering.findOne({ course: courseDoc._id, term: request.term, published: true })
              .populate('course', 'code name')
              .populate('instructors', 'fullName')
              .lean()
          : null) ||
        (await CourseOffering.findOne({ course: courseDoc._id, published: true })
          .sort({ updatedAt: -1 })
          .populate('course', 'code name')
          .populate('instructors', 'fullName')
          .lean());
    }
  }

  return offering;
}

async function loadStudentScheduledSlots(request) {
  const copy =
    (request.term
      ? await StudentSchedule.findOne({
          studentProfile: request.studentProfile?._id || request.studentProfile,
          termId: request.term,
        })
          .sort({ updatedAt: -1 })
          .lean()
      : null) ||
    (await StudentSchedule.findOne({
      studentProfile: request.studentProfile?._id || request.studentProfile,
    })
      .sort({ updatedAt: -1 })
      .lean());

  if (!copy) return [];

  return (copy.courses || []).flatMap((course) =>
    (course.slots || []).map((slot) => ({
      courseCode: course.courseCode,
      courseName: course.courseName,
      type: String(slot.type || '').toLowerCase(),
      groupNumber: slot.groupNumber || null,
      day: slot.day,
      startTime: slot.startTime,
      endTime: slot.endTime,
      room: slot.room || null,
      instructor: slot.instructor || null,
    })),
  );
}

/**
 * Req 47 - compare the student's current slot with available alternatives, remaining seats and timetable clashes.
 */
export async function getSlotChangeAlternativesForStaff(viewer, requestId) {
  const request = await loadScopedRequestForStaff(viewer, requestId);
  const offering = await resolveCourseOfferingForRequest(request);
  const scheduledSlots = await loadStudentScheduledSlots(request);
  const componentType = String(request.componentType || '').toLowerCase();
  const current = request.currentSlot || {};

  const otherScheduledSlots = scheduledSlots.filter(
    (slot) =>
      !(
        String(slot.courseCode || '').trim().toUpperCase() === String(request.courseCode || '').trim().toUpperCase() &&
        slot.type === componentType &&
        isSameSlot(slot, current)
      ),
  );

  const instructorName =
    offering?.instructors?.map((inst) => inst?.fullName).filter(Boolean).join(', ') ||
    current.instructor ||
    null;

  const matchingOfferingSlots = (offering?.slots || []).filter(
    (slot) => String(slot.componentType || slot.type || '').toLowerCase() === componentType,
  );

  const alternatives = matchingOfferingSlots.map((slot) => {
    const capacity = Number(slot.capacity ?? slot.maxCapacity ?? 0);
    const assignedStudentsCount = Number(slot.assignedStudentsCount ?? 0);
    const remainingSeats = Math.max(0, capacity - assignedStudentsCount);
    const isCurrent = isSameSlot(slot, current);
    const clashes = otherScheduledSlots
      .filter((other) => slotsOverlap(slot, other))
      .map((other) => ({
        courseCode: other.courseCode,
        courseName: other.courseName,
        type: other.type,
        groupNumber: other.groupNumber,
        day: other.day,
        startTime: other.startTime,
        endTime: other.endTime,
      }));

    return {
      slotId: String(slot._id),
      type: componentType,
      groupNumber: slot.groupNumber,
      day: slot.day,
      startTime: slot.startTime,
      endTime: slot.endTime,
      room: slot.location || slot.room || null,
      instructor: instructorName,
      capacity,
      assignedStudentsCount,
      remainingSeats,
      isCurrent,
      hasClash: clashes.length > 0,
      clashes,
      eligible: !isCurrent && remainingSeats > 0 && clashes.length === 0,
    };
  });

  const currentMatch = alternatives.find((alt) => alt.isCurrent) || {
    slotId: null,
    type: componentType,
    groupNumber: current.groupNumber || null,
    day: current.day,
    startTime: current.startTime,
    endTime: current.endTime,
    room: current.room || null,
    instructor: current.instructor || instructorName,
    capacity: null,
    assignedStudentsCount: null,
    remainingSeats: null,
    isCurrent: true,
    hasClash: false,
    clashes: [],
    eligible: false,
  };

  return {
    request: presentStaffRequest(request),
    currentSlot: currentMatch,
    alternatives,
  };
}

/**
 * Req 48 - approve or reject an advising-student slot-change request and provide an optional response note.
 * Approval selects the exact replacement slot, revalidates capacity and timetable clashes, and atomically updates
 * the completed schedule and both slot capacities. The schedule remains Ready for Student Review.
 */
export async function decideSlotChangeRequestForStaff(viewer, requestId, payload = {}) {
  const request = await loadScopedRequestForStaff(viewer, requestId);
  if (request.status !== SLOT_CHANGE_STATUS.PENDING) {
    throw conflict(`This slot-change request has already been ${request.status.toLowerCase()}.`);
  }

  const rawDecision = String(payload?.decision ?? '').trim().toLowerCase();
  const isApprove = rawDecision === 'approve' || rawDecision === 'approved';
  const isReject = rawDecision === 'reject' || rawDecision === 'rejected';
  if (!isApprove && !isReject) {
    throw new AppError("decision must be 'approve' or 'reject'.", 400);
  }

  const rawNote = payload?.responseNote ?? payload?.note ?? '';
  const responseNote =
    rawNote === null || rawNote === undefined || String(rawNote).trim() === ''
      ? null
      : String(rawNote).trim();
  if (responseNote && responseNote.length > SLOT_CHANGE_NOTE_MAX_LENGTH) {
    throw new AppError(`Response note must be at most ${SLOT_CHANGE_NOTE_MAX_LENGTH} characters.`, 400);
  }

  const viewerId = viewer.id || viewer._id;
  const profileId = request.studentProfile?._id || request.studentProfile;
  const studentUserId = request.student?._id || request.student;
  const respondedAt = new Date();

  if (isReject) {
    const rejected = await SlotChangeRequest.findOneAndUpdate(
      { _id: request._id, status: SLOT_CHANGE_STATUS.PENDING },
      {
        $set: {
          status: SLOT_CHANGE_STATUS.REJECTED,
          'response.note': responseNote,
          'response.approvedSlot': null,
          'response.respondedBy': viewerId,
          'response.respondedAt': respondedAt,
        },
      },
      { new: true },
    );
    if (!rejected) {
      throw conflict('This slot-change request was already decided or withdrawn.');
    }

    const stillPending = await SlotChangeRequest.countDocuments({
      studentProfile: profileId,
      status: SLOT_CHANGE_STATUS.PENDING,
    });
    if (stillPending === 0) {
      await StudentProfile.updateOne(
        { _id: profileId },
        { $pull: { pendingRequestTypes: PENDING_REQUEST_TYPE } },
      );
      await tryRecordAction(profileId, 'draft_ready_for_review', request.term, viewerId);
    }

    await safeDispatchNotification({
      eventType: NOTIFICATION_EVENT_TYPES.SLOT_CHANGE_REJECTED,
      recipientId: studentUserId,
      resourceId: request._id,
    });

    return getSlotChangeRequestDetailsForStaff(viewer, requestId);
  }

  // Approval path: requires replacementSlotId
  const replacementSlotId = String(payload?.replacementSlotId ?? payload?.slotId ?? '').trim();
  if (!mongoose.isObjectIdOrHexString(replacementSlotId)) {
    throw new AppError('A valid replacementSlotId is required to approve a slot-change request.', 400);
  }

  const offering = await resolveCourseOfferingForRequest(request);
  if (!offering || !offering.published) {
    throw conflict('The course offering for this slot-change request is not available or not published.');
  }

  const componentType = String(request.componentType || '').toLowerCase();
  const current = request.currentSlot || {};

  const replacementSlot = (offering.slots || []).find(
    (s) => String(s._id) === replacementSlotId && String(s.componentType || s.type || '').toLowerCase() === componentType,
  );
  if (!replacementSlot) {
    throw new AppError('The selected replacement slot was not found in the course offering.', 404);
  }

  if (isSameSlot(replacementSlot, current)) {
    throw new AppError('The replacement slot must be different from the student’s current slot.', 400);
  }

  const oldOfferingSlot = (offering.slots || []).find(
    (s) =>
      String(s.componentType || s.type || '').toLowerCase() === componentType &&
      isSameSlot(s, current),
  );

  // Revalidate student schedule status (must remain Ready for Student Review) and timetable clashes
  const [workflowSchedule, studentCopy] = await Promise.all([
    request.schedule ? Schedule.findById(request.schedule) : Schedule.findOne({ student: profileId, term: request.term }),
    StudentSchedule.findOne({ studentProfile: profileId, termId: request.term }).sort({ updatedAt: -1 }),
  ]);

  if (workflowSchedule && workflowSchedule.status !== 'ready_for_student_review') {
    throw conflict('Slot-change requests can only be approved while the schedule is Ready for Student Review.');
  }
  if (!studentCopy || studentCopy.status !== 'Ready for Student Review') {
    throw conflict('The student schedule is not currently Ready for Student Review.');
  }

  const scheduledSlots = await loadStudentScheduledSlots(request);
  const otherScheduledSlots = scheduledSlots.filter(
    (slot) =>
      !(
        String(slot.courseCode || '').trim().toUpperCase() === String(request.courseCode || '').trim().toUpperCase() &&
        slot.type === componentType &&
        isSameSlot(slot, current)
      ),
  );

  const clashingSlots = otherScheduledSlots.filter((other) => slotsOverlap(replacementSlot, other));
  if (clashingSlots.length > 0) {
    const clashSummary = clashingSlots
      .map((c) => `${c.courseCode} ${c.type} (${c.day} ${c.startTime}–${c.endTime})`)
      .join(', ');
    throw conflict(`The replacement slot clashes with: ${clashSummary}.`);
  }

  // Atomically reserve a seat in the replacement slot (ensuring two users cannot take the same final seat)
  const cap = Number(replacementSlot.capacity ?? replacementSlot.maxCapacity ?? 0);
  const reserveResult = await CourseOffering.updateOne(
    {
      _id: offering._id,
      slots: {
        $elemMatch: {
          _id: replacementSlot._id,
          assignedStudentsCount: { $lt: cap },
        },
      },
    },
    { $inc: { 'slots.$.assignedStudentsCount': 1 } },
  );

  if (!reserveResult.modifiedCount) {
    throw conflict('No remaining seats are available in the selected replacement slot.');
  }

  // Release the seat from the old slot if it had assigned students
  if (oldOfferingSlot) {
    await CourseOffering.updateOne(
      {
        _id: offering._id,
        slots: {
          $elemMatch: {
            _id: oldOfferingSlot._id,
            assignedStudentsCount: { $gt: 0 },
          },
        },
      },
      { $inc: { 'slots.$.assignedStudentsCount': -1 } },
    );
  }

  const instructorName =
    offering?.instructors?.map((inst) => inst?.fullName).filter(Boolean).join(', ') ||
    current.instructor ||
    null;

  const approvedSlotSnapshot = {
    type: componentType,
    groupNumber: replacementSlot.groupNumber || null,
    day: replacementSlot.day,
    startTime: replacementSlot.startTime,
    endTime: replacementSlot.endTime,
    room: replacementSlot.location || replacementSlot.room || null,
    instructor: instructorName,
  };

  // Update the student-facing completed schedule copy and keep status Ready for Student Review
  const normalizedCode = String(request.courseCode || '').trim().toUpperCase();
  for (const course of studentCopy.courses || []) {
    if (String(course.courseCode || '').trim().toUpperCase() !== normalizedCode) continue;
    const slotIdx = (course.slots || []).findIndex(
      (s) => String(s.type || '').toLowerCase() === componentType && isSameSlot(s, current),
    );
    if (slotIdx !== -1) {
      course.slots[slotIdx] = approvedSlotSnapshot;
    }
  }
  studentCopy.status = 'Ready for Student Review';
  studentCopy.markModified('courses');
  await studentCopy.save();

  // Also update the draft Schedule entry assignedSlots array if present
  if (workflowSchedule) {
    for (const entry of workflowSchedule.entries || []) {
      if (String(entry.courseOffering) === String(offering._id)) {
        const filteredIds = (entry.assignedSlots || []).filter(
          (id) => !oldOfferingSlot || String(id) !== String(oldOfferingSlot._id),
        );
        if (!filteredIds.some((id) => String(id) === String(replacementSlot._id))) {
          filteredIds.push(replacementSlot._id);
        }
        entry.assignedSlots = filteredIds;
      }
    }
    workflowSchedule.status = 'ready_for_student_review';
    workflowSchedule.slotChangeRequestsOpen = true;
    workflowSchedule.markModified('entries');
    await workflowSchedule.save();
  }

  const approved = await SlotChangeRequest.findOneAndUpdate(
    { _id: request._id, status: SLOT_CHANGE_STATUS.PENDING },
    {
      $set: {
        status: SLOT_CHANGE_STATUS.APPROVED,
        'response.note': responseNote,
        'response.approvedSlot': approvedSlotSnapshot,
        'response.respondedBy': viewerId,
        'response.respondedAt': respondedAt,
      },
    },
    { new: true },
  );

  if (!approved) {
    throw conflict('This slot-change request was already decided or withdrawn.');
  }

  const stillPending = await SlotChangeRequest.countDocuments({
    studentProfile: profileId,
    status: SLOT_CHANGE_STATUS.PENDING,
  });
  if (stillPending === 0) {
    await StudentProfile.updateOne(
      { _id: profileId },
      { $pull: { pendingRequestTypes: PENDING_REQUEST_TYPE } },
    );
    await tryRecordAction(profileId, 'draft_ready_for_review', request.term, viewerId);
  }

  await safeDispatchNotification({
    eventType: NOTIFICATION_EVENT_TYPES.SLOT_CHANGE_APPROVED,
    recipientId: studentUserId,
    resourceId: request._id,
  });

  return getSlotChangeRequestDetailsForStaff(viewer, requestId);
}
