import { Router } from 'express';
import {
  createSlotChangeRequest,
  listMySlotChangeRequests,
  listSlotChangeRequestsForStaff,
  withdrawSlotChangeRequest,
} from '../services/slotChangeRequestService.js';
import SlotChangeRequest from '../models/SlotChangeRequest.js';
import CourseOffering from '../models/CourseOffering.js';
import Schedule from '../models/Schedule.js';
import StudentProfile from '../models/StudentProfile.js';
import StudentSchedule from '../models/StudentSchedule.js';
import { SLOT_CHANGE_STATUS } from '../constants/slotChange.js';
import mongoose from 'mongoose';
import { errorResponse, success } from '../utils/apiResponse.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { allowRoles } from '../middleware/roleMiddleware.js';
import { ROLES } from '../constants/roles.js';

const router = Router();

const viewerId = (req) => req.user?.id || req.user?._id;

const minutes = (time) => {
  const match = /^(\d{1,2}):(\d{2})$/.exec(String(time || ''));
  return match ? Number(match[1]) * 60 + Number(match[2]) : Number.NaN;
};
const overlaps = (a, b) => a.day === b.day && minutes(a.startTime) < minutes(b.endTime) && minutes(b.startTime) < minutes(a.endTime);

async function loadStaffRequest(req) {
  if (!mongoose.isObjectIdOrHexString(req.params.id)) {
    const error = new Error('Invalid request id.'); error.statusCode = 400; throw error;
  }
  const request = await SlotChangeRequest.findById(req.params.id).lean();
  if (!request) { const error = new Error('Slot-change request not found.'); error.statusCode = 404; throw error; }
  if (req.user.role === ROLES.ADVISOR) {
    const profile = await StudentProfile.findById(request.studentProfile).select('advisor').lean();
    if (String(profile?.advisor) !== String(viewerId(req))) {
      const error = new Error('Slot-change request not found.'); error.statusCode = 404; throw error;
    }
  }
  return request;
}

async function slotAlternatives(request) {
  const schedule = await Schedule.findById(request.schedule).lean();
  if (!schedule) { const error = new Error('The request schedule was not found.'); error.statusCode = 404; throw error; }
  const offerings = await CourseOffering.find({ _id: { $in: schedule.entries.map((entry) => entry.courseOffering) } })
    .populate('course', 'code name').lean();
  const offeringById = new Map(offerings.map((offering) => [String(offering._id), offering]));
  const targetEntry = schedule.entries.find((entry) => {
    const offering = offeringById.get(String(entry.courseOffering));
    return String(offering?.course?.code || '').toUpperCase() === request.courseCode.toUpperCase();
  });
  const targetOffering = targetEntry && offeringById.get(String(targetEntry.courseOffering));
  if (!targetOffering) { const error = new Error('The requested course is no longer in the schedule.'); error.statusCode = 404; throw error; }
  const current = (targetOffering.slots || []).find((slot) =>
    (targetEntry.assignedSlots || []).some((id) => String(id) === String(slot._id)) &&
    slot.componentType === request.componentType && slot.day === request.currentSlot.day &&
    slot.startTime === request.currentSlot.startTime && slot.endTime === request.currentSlot.endTime,
  );
  if (!current) { const error = new Error('The current slot is no longer assigned.'); error.statusCode = 409; throw error; }

  const held = [];
  for (const entry of schedule.entries) {
    const offering = offeringById.get(String(entry.courseOffering));
    for (const slot of offering?.slots || []) {
      if ((entry.assignedSlots || []).some((id) => String(id) === String(slot._id)) && String(slot._id) !== String(current._id)) {
        held.push({ slot, code: offering.course?.code || 'another course' });
      }
    }
  }
  const present = (slot, isCurrent = false) => {
    const seatsLeft = slot.capacity == null
      ? null
      : Math.max(0, Number(slot.capacity) - Number(slot.assignedStudentsCount || 0));
    const clash = held.find(({ slot: other }) => overlaps(slot, other));
    return {
      slotId: String(slot._id), current: isCurrent, groupNumber: slot.groupNumber,
      day: slot.day, startTime: slot.startTime, endTime: slot.endTime,
      room: slot.location, seatsLeft, clash: Boolean(clash),
      clashReason: clash ? `overlaps ${clash.code}, ${clash.slot.day} ${clash.slot.startTime}` : null,
    };
  };
  return [present(current, true), ...(targetOffering.slots || [])
    .filter((slot) => slot.componentType === request.componentType && String(slot._id) !== String(current._id))
    .map((slot) => present(slot))];
}

const handle = (res, action, okMessage, fallbackMessage) =>
  action
    .then((data) => success(res, data, okMessage))
    .catch((error) => {
      if (res.headersSent) return undefined;
      const status = error.statusCode || 500;
      return errorResponse(res, error.message || fallbackMessage, status, error.data);
    });

router.use(requireAuth);

// Req 40 create / Req 41 list my requests (advising students only).
router
  .route('/me')
  .post(allowRoles(ROLES.ADVISING_STUDENT), (req, res) =>
    handle(res, createSlotChangeRequest(viewerId(req), req.body), 'Slot-change request submitted.', 'Failed to submit the slot-change request.'),
  )
  .get(allowRoles(ROLES.ADVISING_STUDENT), (req, res) =>
    handle(res, listMySlotChangeRequests(viewerId(req)), 'Slot-change requests retrieved.', 'Failed to retrieve your slot-change requests.'),
  );

// Req 42: withdraw an own pending request.
router.post('/me/:id/withdraw', allowRoles(ROLES.ADVISING_STUDENT), (req, res) =>
  handle(res, withdrawSlotChangeRequest(viewerId(req), req.params.id), 'Slot-change request withdrawn.', 'Failed to withdraw the request.'),
);

router.get('/:id/alternatives', allowRoles(ROLES.ADVISOR, ROLES.COORDINATOR), (req, res) =>
  handle(res, loadStaffRequest(req).then(slotAlternatives), 'Slot alternatives retrieved.', 'Failed to retrieve slot alternatives.'),
);

router.patch('/:id/decision', allowRoles(ROLES.ADVISOR, ROLES.COORDINATOR), async (req, res) => {
  try {
    const request = await loadStaffRequest(req);
    if (request.status !== SLOT_CHANGE_STATUS.PENDING) {
      const error = new Error(`This request is already ${request.status.toLowerCase()}.`); error.statusCode = 409; throw error;
    }
    const decision = String(req.body?.decision || '').toLowerCase();
    const note = String(req.body?.note || '').trim();
    if (!['approve', 'reject'].includes(decision)) {
      const error = new Error("Decision must be 'approve' or 'reject'."); error.statusCode = 400; throw error;
    }

    let approvedSlot = null;
    if (decision === 'approve') {
      if (!mongoose.isObjectIdOrHexString(req.body?.replacementSlotId)) {
        const error = new Error('Choose an alternative slot before approving.'); error.statusCode = 400; throw error;
      }
      const alternatives = await slotAlternatives(request);
      const selected = alternatives.find((item) => item.slotId === String(req.body.replacementSlotId));
      if (!selected || selected.current || selected.clash || selected.seatsLeft < 1) {
        const error = new Error('The selected slot is full or clashes with the schedule. Choose another slot.'); error.statusCode = 409; throw error;
      }
      const schedule = await Schedule.findById(request.schedule).lean();
      if (!schedule || schedule.status !== 'ready_for_student_review') {
        const error = new Error('The schedule is no longer ready for student review.'); error.statusCode = 409; throw error;
      }
      const offerings = await CourseOffering.find({ _id: { $in: schedule.entries.map((entry) => entry.courseOffering) } })
        .populate('course', 'code').lean();
      const offering = offerings.find((item) => String(item.course?.code || '').toUpperCase() === request.courseCode.toUpperCase());
      const entry = schedule.entries.find((item) => String(item.courseOffering) === String(offering?._id));
      const slot = offering?.slots.find((item) => String(item._id) === String(req.body.replacementSlotId));
      const oldSlot = offering?.slots.find((item) => (entry?.assignedSlots || []).some((id) => String(id) === String(item._id)) &&
        item.componentType === request.componentType && item.day === request.currentSlot.day && item.startTime === request.currentSlot.startTime && item.endTime === request.currentSlot.endTime);
      if (!entry || !slot || !oldSlot) { const error = new Error('The current or replacement slot is no longer available.'); error.statusCode = 409; throw error; }

      const reserved = await CourseOffering.findOneAndUpdate(
        { _id: offering._id, published: true, $expr: { $anyElementTrue: { $map: {
          input: '$slots', as: 'candidate', in: { $and: [
            { $eq: ['$$candidate._id', slot._id] },
            { $lt: [{ $ifNull: ['$$candidate.assignedStudentsCount', 0] }, '$$candidate.capacity'] },
          ] },
        } } } },
        { $inc: { 'slots.$.assignedStudentsCount': 1 } }, { new: true },
      ).lean();
      if (!reserved) { const error = new Error('The selected slot is full. Choose another slot.'); error.statusCode = 409; throw error; }
      const updatedSchedule = await Schedule.findOneAndUpdate(
        { _id: schedule._id, status: 'ready_for_student_review', __v: schedule.__v },
        { $set: { 'entries.$[entry].assignedSlots.$[slotId]': slot._id }, $inc: { __v: 1 } },
        { arrayFilters: [{ 'entry._id': entry._id }, { slotId: oldSlot._id }], new: true },
      ).lean();
      if (!updatedSchedule) {
        await CourseOffering.updateOne({ _id: offering._id, 'slots._id': slot._id, 'slots.assignedStudentsCount': { $gt: 0 } }, { $inc: { 'slots.$.assignedStudentsCount': -1 } });
        const error = new Error('The schedule changed while approving. Refresh and try again.'); error.statusCode = 409; throw error;
      }
      await CourseOffering.updateOne({ _id: offering._id, 'slots._id': oldSlot._id, 'slots.assignedStudentsCount': { $gt: 0 } }, { $inc: { 'slots.$.assignedStudentsCount': -1 } });
      const studentCopy = await StudentSchedule.findOne({ studentProfile: request.studentProfile, termId: request.term }).lean();
      if (studentCopy) {
        const copyCourse = (studentCopy.courses || []).find((course) => String(course.courseCode || '').toUpperCase() === request.courseCode.toUpperCase());
        const copySlot = (copyCourse?.slots || []).find((item) => item.type === request.componentType && item.day === request.currentSlot.day && item.startTime === request.currentSlot.startTime && item.endTime === request.currentSlot.endTime);
        if (copySlot) {
          await StudentSchedule.updateOne(
            { _id: studentCopy._id, 'courses.courseCode': copyCourse.courseCode },
            { $set: {
              'courses.$[course].slots.$[slot].type': slot.componentType,
              'courses.$[course].slots.$[slot].groupNumber': slot.groupNumber,
              'courses.$[course].slots.$[slot].day': slot.day,
              'courses.$[course].slots.$[slot].startTime': slot.startTime,
              'courses.$[course].slots.$[slot].endTime': slot.endTime,
              'courses.$[course].slots.$[slot].room': slot.location,
            } },
            { arrayFilters: [
              { 'course.courseCode': copyCourse.courseCode },
              { 'slot.type': request.componentType, 'slot.day': request.currentSlot.day, 'slot.startTime': request.currentSlot.startTime, 'slot.endTime': request.currentSlot.endTime },
            ] },
          );
        }
      }
      approvedSlot = { type: slot.componentType, groupNumber: slot.groupNumber, day: slot.day, startTime: slot.startTime, endTime: slot.endTime, room: slot.location };
    }

    const updated = await SlotChangeRequest.findOneAndUpdate(
      { _id: request._id, status: SLOT_CHANGE_STATUS.PENDING },
      { $set: {
        status: decision === 'approve' ? SLOT_CHANGE_STATUS.APPROVED : SLOT_CHANGE_STATUS.REJECTED,
        'response.note': note || null, 'response.approvedSlot': approvedSlot,
        'response.respondedBy': viewerId(req), 'response.respondedAt': new Date(),
      } }, { new: true },
    ).populate('response.respondedBy', 'fullName role').lean();
    if (!updated) { const error = new Error('This request was already answered.'); error.statusCode = 409; throw error; }

    const pending = await SlotChangeRequest.exists({ studentProfile: request.studentProfile, status: SLOT_CHANGE_STATUS.PENDING });
    if (!pending) await StudentProfile.updateOne({ _id: request.studentProfile }, { $pull: { pendingRequestTypes: 'Slot Change' } });
    return success(res, updated, 'Slot-change request decided.');
  } catch (error) {
    return errorResponse(res, error.message || 'Failed to decide the request.', error.statusCode || 500, error.data);
  }
});

// Req 43: Advisor sees assigned advising students, Coordinator sees all.
router.get('/', allowRoles(ROLES.ADVISOR, ROLES.COORDINATOR), (req, res) =>
  handle(res, listSlotChangeRequestsForStaff(req.user), 'Slot-change requests retrieved.', 'Failed to retrieve slot-change requests.'),
);

export default router;
