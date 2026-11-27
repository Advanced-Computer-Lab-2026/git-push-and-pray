import mongoose from 'mongoose';
import CourseOffering from '../models/CourseOffering.js';
import Schedule from '../models/Schedule.js';
import SlotChangeRequest from '../models/SlotChangeRequest.js';
import StudentProfile from '../models/StudentProfile.js';
import StudentSchedule from '../models/StudentSchedule.js';
import { NOTIFICATION_EVENT_TYPES } from '../constants/notificationEvents.js';
import { ROLES } from '../constants/roles.js';
import {
  PENDING_REQUEST_TYPE, SLOT_CHANGE_NOTE_MAX_LENGTH, SLOT_CHANGE_STATUS,
} from '../constants/slotChange.js';
import { SCHEDULE_STATUS } from '../constants/scheduleStatus.js';
import { AppError } from '../utils/AppError.js';
import { DAYS } from '../utils/scheduleSchemas.js';
import { safeDispatchNotification } from './notificationService.js';
import { slotsOverlap } from './slotAssignmentService.js';
import { presentSlotChangeRequest } from './slotChangeRequestService.js';
import { recordWorkflowAction } from './workflowStatusService.js';

const sameId = (a, b) => String(a) === String(b);

async function getRequest(viewer, id, session = null) {
  if (![ROLES.ADVISOR, ROLES.COORDINATOR].includes(viewer.role)) {
    throw new AppError('Only Advisors and Coordinators can review slot-change requests.', 403);
  }
  if (!mongoose.isObjectIdOrHexString(id)) throw new AppError('Invalid request ID.', 400);
  const request = await SlotChangeRequest.findById(id)
    .session(session)
    .populate('response.respondedBy', 'fullName role')
    .lean();
  if (!request) throw new AppError('Slot-change request not found.', 404);

  const profile = await StudentProfile.findById(request.studentProfile)
    .session(session)
    .populate('user', 'role')
    .lean();
  if (profile?.user?.role !== ROLES.ADVISING_STUDENT || !sameId(profile.user._id, request.student)
    || (viewer.role === ROLES.ADVISOR && !sameId(profile.advisor, viewer.id || viewer._id))) {
    throw new AppError('Slot-change request not found.', 404);
  }
  return request;
}

const matchesOriginal = (slot, current) =>
  slot.type === current.type && slot.day === current.day
  && slot.startTime === current.startTime && slot.endTime === current.endTime
  && (current.groupNumber == null || String(slot.groupNumber) === String(current.groupNumber))
  && (current.room == null || slot.room === current.room);

const describe = (slot, offering) => ({
  type: slot.componentType,
  groupNumber: slot.groupNumber,
  day: slot.day,
  startTime: slot.startTime,
  endTime: slot.endTime,
  room: slot.location,
  instructor: (offering.instructors || []).map((value) => value.fullName).filter(Boolean).join(', '),
});

const seatCount = (slot) => slot.assignedStudentsCount ?? 0;

async function getReplacementContext(request, session = null) {
  const schedule = await Schedule.findOne({
    _id: request.schedule, student: request.studentProfile, term: request.term, status: SCHEDULE_STATUS.READY,
  }).session(session).lean();
  if (!schedule) throw new AppError('The schedule is no longer ready for student review.', 409);

  const offerings = await CourseOffering.find({ _id: { $in: schedule.entries.map((entry) => entry.courseOffering) } })
    .session(session).populate('course', 'code').populate('instructors', 'fullName').lean();
  const entryByOffering = new Map(schedule.entries.map((entry) => [String(entry.courseOffering), entry]));
  const offering = offerings.find((item) => String(item.course?.code).toUpperCase() === request.courseCode);
  if (!offering?.published) throw new AppError('The requested course is no longer in a published offering on this schedule.', 409);
  const entry = entryByOffering.get(String(offering._id));
  const original = offering.slots.find((slot) => entry.assignedSlots.some((id) => sameId(id, slot._id))
    && matchesOriginal(describe(slot, offering), request.currentSlot));
  if (!original) throw new AppError('The requested slot is no longer assigned to this student.', 409);

  const otherSlots = offerings.flatMap((item) => {
    const held = new Set(entryByOffering.get(String(item._id)).assignedSlots.map(String));
    return item.slots.filter((slot) => held.has(String(slot._id)) && !sameId(slot._id, original._id))
      .map((slot) => ({ code: item.course?.code, ...describe(slot, item) }));
  });
  const alternatives = offering.slots
    .filter((slot) => slot.componentType === request.componentType && DAYS.includes(slot.day) && !sameId(slot._id, original._id))
    .map((slot) => ({
      id: String(slot._id),
      ...describe(slot, offering),
      remaining: Math.max(0, slot.capacity - seatCount(slot)),
      clashes: otherSlots.filter((other) => slotsOverlap(slot, other)),
    }))
    .sort((a, b) => DAYS.indexOf(a.day) - DAYS.indexOf(b.day) || a.startTime.localeCompare(b.startTime));
  return { schedule, offering, entry, original, alternatives };
}

export async function reviewSlotChange(viewer, id) {
  const request = await getRequest(viewer, id);
  const result = { ...presentSlotChangeRequest(request), alternatives: [], replacementIssue: null };
  if (request.status !== SLOT_CHANGE_STATUS.PENDING) return result;
  try {
    const { alternatives } = await getReplacementContext(request);
    return { ...result, alternatives };
  } catch (error) {
    if (error.statusCode !== 409) throw error;
    return { ...result, replacementIssue: error.message };
  }
}

async function applyReplacement(request, id, session) {
  const { schedule, offering, entry, original, alternatives } = await getReplacementContext(request, session);
  const selected = alternatives.find((slot) => slot.id === id);
  if (!selected) throw new AppError('Choose an alternative for the requested component.', 400);
  if (selected.remaining === 0) throw new AppError('This slot is full. Choose another slot.', 409);
  if (selected.clashes.length > 0) throw new AppError('This slot overlaps another class on the student’s timetable.', 409);
  if (seatCount(original) < 1) throw new AppError('The current slot’s seat count is out of sync. Refresh and check the offering.', 409);

  const nextSlot = offering.slots.find((slot) => sameId(slot._id, id));
  const approvedSlot = describe(nextSlot, offering);
  const seats = await CourseOffering.updateOne(
    { _id: offering._id, published: true },
    { $inc: { 'slots.$[current].assignedStudentsCount': -1, 'slots.$[next].assignedStudentsCount': 1 } },
    { session, arrayFilters: [{ 'current._id': original._id }, { 'next._id': nextSlot._id }] },
  );
  if (seats.modifiedCount !== 1) throw new AppError('The offering changed. Refresh and choose a replacement again.', 409);

  const assignment = await Schedule.updateOne(
    { _id: schedule._id, status: SCHEDULE_STATUS.READY },
    { $set: { 'entries.$[entry].assignedSlots.$[current]': nextSlot._id }, $inc: { __v: 1 } },
    { session, arrayFilters: [{ 'entry._id': entry._id }, { current: original._id }] },
  );
  if (assignment.modifiedCount !== 1) throw new AppError('The schedule changed. Refresh and try again.', 409);

  const copy = await StudentSchedule.findOne({
    studentProfile: request.studentProfile, termId: request.term, status: 'Ready for Student Review',
  }).session(session);
  const course = copy?.courses.find((item) => item.courseCode.toUpperCase() === request.courseCode);
  const index = course?.slots.findIndex((slot) => matchesOriginal(slot, request.currentSlot)) ?? -1;
  if (index < 0) throw new AppError('The student’s schedule changed. Refresh and try again.', 409);
  course.slots.set(index, approvedSlot);
  await copy.save({ session });
  return approvedSlot;
}

export async function decideSlotChange(viewer, id, payload) {
  const decision = payload?.decision;
  const note = typeof payload?.note === 'string' ? payload.note.trim() : '';
  const replacementId = payload?.replacementId;
  const approved = decision === SLOT_CHANGE_STATUS.APPROVED;
  if (!approved && decision !== SLOT_CHANGE_STATUS.REJECTED) throw new AppError('Choose approval or rejection.', 400);
  if (note.length > SLOT_CHANGE_NOTE_MAX_LENGTH) {
    throw new AppError(`The response note must be at most ${SLOT_CHANGE_NOTE_MAX_LENGTH} characters.`, 400);
  }
  if (approved && (typeof replacementId !== 'string' || !mongoose.isObjectIdOrHexString(replacementId))) {
    throw new AppError('Choose a valid replacement slot before approving.', 400);
  }

  const actor = viewer.id || viewer._id;
  let result;
  try {
    // Conflicting writes retry against fresh seat counts. Every changed record commits together.
    result = await mongoose.connection.transaction(async (session) => {
      const request = await getRequest(viewer, id, session);
      if (request.status !== SLOT_CHANGE_STATUS.PENDING) {
        throw new AppError('This request has already been answered or withdrawn.', 409);
      }
      const approvedSlot = approved ? await applyReplacement(request, replacementId, session) : null;
      const updated = await SlotChangeRequest.findOneAndUpdate(
        { _id: id, status: SLOT_CHANGE_STATUS.PENDING },
        { $set: { status: decision, response: { note, approvedSlot, respondedAt: new Date(), respondedBy: actor } } },
        { session, new: true },
      ).populate('response.respondedBy', 'fullName role').lean();
      if (!updated) throw new AppError('This request has already been answered or withdrawn.', 409);

      const stillPending = await SlotChangeRequest.exists({
        studentProfile: request.studentProfile, status: SLOT_CHANGE_STATUS.PENDING,
      }).session(session);
      // Touch the profile on every decision so simultaneous decisions on separate requests
      // for the same student cannot both leave the last pending marker in place.
      await StudentProfile.updateOne(
        { _id: request.studentProfile },
        stillPending ? { $addToSet: { pendingRequestTypes: PENDING_REQUEST_TYPE } }
          : { $pull: { pendingRequestTypes: PENDING_REQUEST_TYPE } },
        { session },
      );
      return { updated, stillPending };
    });
  } catch (error) {
    if (error.code === 20 || /Transaction numbers are only allowed/.test(error.message)) {
      throw new AppError('Saving a decision requires a MongoDB replica set. Ask the system administrator to check the database configuration.', 503);
    }
    throw error;
  }

  const { updated, stillPending } = result;
  if (!stillPending) {
    try {
      if (await Schedule.exists({ _id: updated.schedule, status: SCHEDULE_STATUS.READY })) {
        await recordWorkflowAction(updated.studentProfile, 'draft_ready_for_review', { term: updated.term, actor });
      }
    } catch (error) {
      if (error.statusCode !== 409) console.error('Could not refresh slot-change workflow status:', error.message);
    }
  }
  await safeDispatchNotification({
    eventType: approved ? NOTIFICATION_EVENT_TYPES.SLOT_CHANGE_APPROVED : NOTIFICATION_EVENT_TYPES.SLOT_CHANGE_REJECTED,
    recipientId: updated.student,
    resourceId: updated._id,
  });
  return presentSlotChangeRequest(updated);
}
