import mongoose from 'mongoose';
import CourseOffering from '../models/CourseOffering.js';
import Schedule from '../models/Schedule.js';
import StudentProfile from '../models/StudentProfile.js';
import User from '../models/User.js';
import { SCHEDULE_STATUSES } from '../constants/scheduleStatus.js';
import { AppError } from '../utils/AppError.js';

// Reqs 75-78: list, assign, change and remove lecture/tutorial/lab slots in a student's draft schedule.
// The seat counter is CourseOffering.slots[].assignedStudentsCount; remaining = capacity - assigned.

const DRAFT_STATUS = 'draft';

const toObjectId = (value, label) => {
  if (!mongoose.isValidObjectId(value) || !/^[0-9a-fA-F]{24}$/.test(String(value))) {
    throw new AppError(`Invalid ${label} ID.`, 400);
  }
  return new mongoose.Types.ObjectId(String(value));
};

const toMinutes = (time) => {
  const match = /^(\d{1,2}):(\d{2})$/.exec(String(time ?? '').trim());
  if (!match) return Number.NaN;
  return Number(match[1]) * 60 + Number(match[2]);
};

export const slotsOverlap = (a, b) => {
  if (a.day !== b.day) return false;
  const [aStart, aEnd, bStart, bEnd] = [a.startTime, a.endTime, b.startTime, b.endTime].map(toMinutes);
  if ([aStart, aEnd, bStart, bEnd].some(Number.isNaN)) {
    throw new AppError('A slot has an invalid time, so overlaps cannot be checked.', 422);
  }
  return aStart < bEnd && bStart < aEnd;
};

const describeSlot = (offering, slot) =>
  `${offering.course?.code ?? 'Course'} ${slot.componentType} (${slot.day} ${slot.startTime}–${slot.endTime})`;

const serializeSlot = (slot, assignedIds) => {
  const capacity = Number(slot.capacity ?? 0);
  const assigned = Math.min(Math.max(Number(slot.assignedStudentsCount ?? 0), 0), capacity);
  const remaining = Math.max(capacity - assigned, 0);
  return {
    id: String(slot._id),
    type: slot.componentType,
    groupNumber: slot.groupNumber,
    day: slot.day,
    startTime: slot.startTime,
    endTime: slot.endTime,
    location: slot.location,
    capacity,
    assigned,
    remaining,
    full: remaining === 0,
    assignedToStudent: assignedIds.has(String(slot._id)),
  };
};

async function loadContext(studentId, termId) {
  if (termId) toObjectId(termId, 'term');
  const userId = toObjectId(studentId, 'student');
  const [user, profile] = await Promise.all([
    User.findById(userId).select('fullName email').lean(),
    StudentProfile.findOne({ user: userId }).select('_id').lean(),
  ]);
  if (!user || !profile) throw new AppError('Student not found.', 404);

  const schedule = await Schedule.findOne({ student: profile._id, status: { $in: SCHEDULE_STATUSES }, ...(termId ? { term: termId } : {}) })
    .sort({ updatedAt: -1 })
    .lean();
  if (!schedule) throw new AppError('This student has no draft schedule.', 404);
  return { user, schedule };
}

// Reqs 80-82: slots can only change while the schedule is a draft (reopen a processed one first).
const assertEditable = (schedule) => {
  if (schedule.status !== DRAFT_STATUS) {
    throw new AppError(`The schedule is "${schedule.status}" and can no longer be edited. Reopen it first.`, 409);
  }
};

const findEntry = (schedule, offeringId) =>
  (schedule.entries || []).find((entry) => String(entry.courseOffering) === String(offeringId));

async function loadOfferings(ids) {
  const offerings = await CourseOffering.find({ _id: { $in: ids } })
    .populate('course', 'code name')
    .lean();
  return new Map(offerings.map((offering) => [String(offering._id), offering]));
}

// The draft schedule with, for each course, the slots the student currently holds.
export async function getDraftSchedule(studentId, termId) {
  const { user, schedule } = await loadContext(studentId, termId);
  const offerings = await loadOfferings((schedule.entries || []).map((entry) => entry.courseOffering));

  const courses = (schedule.entries || [])
    .map((entry) => {
      const offering = offerings.get(String(entry.courseOffering));
      if (!offering) return null;
      const assignedIds = new Set((entry.assignedSlots || []).map(String));
      return {
        offeringId: String(offering._id),
        courseCode: offering.course?.code ?? '',
        courseName: offering.course?.name ?? '',
        published: Boolean(offering.published),
        assignedSlots: (offering.slots || [])
          .filter((slot) => assignedIds.has(String(slot._id)))
          .map((slot) => serializeSlot(slot, assignedIds)),
      };
    })
    .filter(Boolean);

  return {
    student: { id: String(user._id), fullName: user.fullName, email: user.email },
    schedule: { id: String(schedule._id), status: schedule.status, editable: schedule.status === DRAFT_STATUS },
    courses,
  };
}

// Req 75: the lecture/tutorial/lab slots of one draft course. Published offerings only.
export async function getCourseSlots(studentId, offeringId, termId) {
  const offeringOid = toObjectId(offeringId, 'offering');
  const { schedule } = await loadContext(studentId, termId);
  const entry = findEntry(schedule, offeringOid);
  if (!entry) throw new AppError('That course is not in the student\'s draft schedule.', 404);

  const offering = await CourseOffering.findOne({ _id: offeringOid, published: true })
    .populate('course', 'code name')
    .lean();
  if (!offering) throw new AppError('That course offering is not published.', 404);

  const assignedIds = new Set((entry.assignedSlots || []).map(String));
  return {
    offeringId: String(offering._id),
    courseCode: offering.course?.code ?? '',
    courseName: offering.course?.name ?? '',
    slots: (offering.slots || []).map((slot) => serializeSlot(slot, assignedIds)),
  };
}

// Atomic seat reservation: only succeeds while assigned < capacity. Returns null when the slot is full.
function reserveSeat(offeringId, slotId) {
  return CourseOffering.findOneAndUpdate(
    {
      _id: offeringId,
      published: true,
      $expr: {
        $anyElementTrue: {
          $map: {
            input: '$slots',
            as: 's',
            in: {
              $and: [
                { $eq: ['$$s._id', slotId] },
                { $lt: [{ $ifNull: ['$$s.assignedStudentsCount', 0] }, '$$s.capacity'] },
              ],
            },
          },
        },
      },
    },
    { $inc: { 'slots.$[s].assignedStudentsCount': 1 } },
    { arrayFilters: [{ 's._id': slotId }], new: true },
  ).lean();
}

// Atomic seat release: never takes the counter below zero. Returns null when it was already zero.
function releaseSeat(offeringId, slotId) {
  return CourseOffering.findOneAndUpdate(
    { _id: offeringId, slots: { $elemMatch: { _id: slotId, assignedStudentsCount: { $gt: 0 } } } },
    { $inc: { 'slots.$.assignedStudentsCount': -1 } },
    { new: true },
  ).lean();
}

// Guards the schedule write against a concurrent change to the same schedule (optimistic version check).
const versionFilter = (schedule) => ({
  _id: schedule._id,
  status: DRAFT_STATUS,
  __v: schedule.__v === undefined ? { $exists: false } : schedule.__v,
});

// Shared checks for assign and change. `replacingId` is the slot being swapped out (ignored for overlaps).
async function prepare(studentId, offeringId, slotId, replacingId, termId) {
  const offeringOid = toObjectId(offeringId, 'offering');
  const slotOid = toObjectId(slotId, 'slot');
  const { schedule } = await loadContext(studentId, termId);
  assertEditable(schedule);
  const entry = findEntry(schedule, offeringOid);
  if (!entry) throw new AppError('That course is not in the student\'s draft schedule.', 404);

  const offerings = await loadOfferings((schedule.entries || []).map((item) => item.courseOffering));
  const offering = offerings.get(String(offeringOid));
  if (!offering || !offering.published) throw new AppError('That course offering is not published.', 404);

  const slot = (offering.slots || []).find((item) => String(item._id) === String(slotOid));
  if (!slot) throw new AppError('Slot not found in this course offering.', 404);

  const held = new Set((entry.assignedSlots || []).map(String));
  const isHeld = (id) => held.has(String(id));

  // Clash with any other draft slot of the student (every course, not only this one).
  for (const other of schedule.entries || []) {
    const otherOffering = offerings.get(String(other.courseOffering));
    if (!otherOffering) continue;
    for (const otherSlot of otherOffering.slots || []) {
      if (!(other.assignedSlots || []).some((id) => String(id) === String(otherSlot._id))) continue;
      if (String(otherSlot._id) === String(slotOid)) continue;
      if (replacingId && String(otherSlot._id) === String(replacingId)) continue;
      if (slotsOverlap(slot, otherSlot)) {
        throw new AppError(
          `Overlaps with ${describeSlot(otherOffering, otherSlot)} already in the student's draft schedule.`,
          409,
        );
      }
    }
  }

  return { schedule, offeringOid, slotOid, offering, slot, isHeld, entry };
}

// Req 76: assign one slot (one lecture, one tutorial, one lab per course).
export async function assignSlot(studentId, offeringId, slotId, termId) {
  const ctx = await prepare(studentId, offeringId, slotId, null, termId);
  const { schedule, offeringOid, slotOid, offering, slot, entry } = ctx;

  if (ctx.isHeld(slotOid)) throw new AppError('That slot is already assigned to the student.', 409);
  const sameType = (offering.slots || []).find(
    (item) => item.componentType === slot.componentType && ctx.isHeld(item._id),
  );
  if (sameType) {
    throw new AppError(`The course already has a ${slot.componentType} slot assigned. Use change instead.`, 409);
  }

  const reserved = await reserveSeat(offeringOid, slotOid);
  if (!reserved) throw new AppError(`${describeSlot(offering, slot)} is full.`, 409);

  try {
    const updated = await Schedule.findOneAndUpdate(
      {
        ...versionFilter(schedule),
        entries: { $elemMatch: { _id: entry._id, assignedSlots: { $ne: slotOid } } },
      },
      { $push: { 'entries.$.assignedSlots': slotOid }, $inc: { __v: 1 } },
      { new: true },
    ).lean();
    if (!updated) throw new AppError('The draft schedule was changed by someone else. Refresh and try again.', 409);
  } catch (error) {
    await releaseSeat(offeringOid, slotOid);
    throw error;
  }

  return getDraftView(studentId, offeringOid, termId);
}

// Req 77: replace an assigned slot with another slot of the same type. Reserve the new seat first, then release the old one.
export async function changeSlot(studentId, offeringId, oldSlotId, newSlotId, termId) {
  const oldOid = toObjectId(oldSlotId, 'current slot');
  const ctx = await prepare(studentId, offeringId, newSlotId, oldOid, termId);
  const { schedule, offeringOid, slotOid, offering, slot, entry } = ctx;

  if (!ctx.isHeld(oldOid)) throw new AppError('The slot being changed is not assigned to the student.', 404);
  if (String(oldOid) === String(slotOid)) throw new AppError('Choose a different slot to change to.', 400);
  const oldSlot = (offering.slots || []).find((item) => String(item._id) === String(oldOid));
  if (!oldSlot) throw new AppError('The slot being changed was not found in this course offering.', 404);
  if (oldSlot.componentType !== slot.componentType) {
    throw new AppError(`A ${oldSlot.componentType} slot can only be changed to another ${oldSlot.componentType} slot.`, 400);
  }
  if (ctx.isHeld(slotOid)) throw new AppError('That slot is already assigned to the student.', 409);

  const reserved = await reserveSeat(offeringOid, slotOid);
  if (!reserved) throw new AppError(`${describeSlot(offering, slot)} is full.`, 409);

  try {
    const updated = await Schedule.findOneAndUpdate(
      {
        ...versionFilter(schedule),
        entries: { $elemMatch: { _id: entry._id, assignedSlots: oldOid } },
      },
      { $set: { 'entries.$[e].assignedSlots.$[o]': slotOid }, $inc: { __v: 1 } },
      { arrayFilters: [{ 'e._id': entry._id }, { o: oldOid }], new: true },
    ).lean();
    if (!updated) throw new AppError('The draft schedule was changed by someone else. Refresh and try again.', 409);
  } catch (error) {
    await releaseSeat(offeringOid, slotOid);
    throw error;
  }

  await releaseSeat(offeringOid, oldOid);
  return getDraftView(studentId, offeringOid, termId);
}

// Req 78: remove an assigned slot. The seat is freed only if the assignment really existed.
export async function removeSlot(studentId, offeringId, slotId, termId) {
  const offeringOid = toObjectId(offeringId, 'offering');
  const slotOid = toObjectId(slotId, 'slot');
  const { schedule } = await loadContext(studentId, termId);
  assertEditable(schedule);
  const entry = findEntry(schedule, offeringOid);
  if (!entry) throw new AppError('That course is not in the student\'s draft schedule.', 404);

  const result = await Schedule.updateOne(
    { _id: schedule._id, status: DRAFT_STATUS, entries: { $elemMatch: { _id: entry._id, assignedSlots: slotOid } } },
    { $pull: { 'entries.$.assignedSlots': slotOid }, $inc: { __v: 1 } },
  );
  if (result.modifiedCount !== 1) throw new AppError('That slot is not assigned to the student.', 404);

  await releaseSeat(offeringOid, slotOid);
  return getDraftView(studentId, offeringOid, termId);
}

// Fresh server state returned after every write so the UI never guesses.
async function getDraftView(studentId, offeringOid, termId) {
  const [draft, course] = await Promise.all([getDraftSchedule(studentId, termId), getCourseSlots(studentId, offeringOid, termId)]);
  return { ...draft, course };
}
