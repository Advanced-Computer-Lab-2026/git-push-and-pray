import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { SCHEDULE_STATUS, SCHEDULE_STATUSES } from '../constants/scheduleStatus.js';
import CourseOffering from '../models/CourseOffering.js';
import Schedule from '../models/Schedule.js';
import StudentProfile from '../models/StudentProfile.js';
import { AppError } from '../utils/AppError.js';
import { DAYS } from '../utils/scheduleSchemas.js';
import { createOpenDraft, getDraftCourseSelection } from './mandatoryCourseSelectionService.js';
import { validateSchedule } from './scheduleValidationService.js';
import { scoreScheduleProposal, slotsClash, solveAutoSchedule } from './autoBuilderAlgorithm.js';

const PROPOSAL_TTL_MS = 15 * 60 * 1000;
const proposals = new Map();

function pruneExpiredProposals() {
  const now = Date.now();
  for (const [id, item] of proposals.entries()) {
    if (now - item.createdAt > PROPOSAL_TTL_MS) proposals.delete(id);
  }
}

function reserveSeatAtomic(offeringId, slotId) {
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

function releaseSeatAtomic(offeringId, slotId) {
  return CourseOffering.findOneAndUpdate(
    { _id: offeringId, slots: { $elemMatch: { _id: slotId, assignedStudentsCount: { $gt: 0 } } } },
    { $inc: { 'slots.$.assignedStudentsCount': -1 } },
    { new: true },
  ).lean();
}

function buildWeeklyPreview(slots = [], term = null, totalCreditHours = 0, courseEntriesMeta = []) {
  const sessionsByDay = new Map(DAYS.map((day) => [day, []]));
  for (const slot of slots) {
    const arr = sessionsByDay.get(slot.day);
    if (!arr) continue;
    arr.push({
      offeringId: slot.offeringId,
      slotId: slot.slotId,
      courseCode: slot.courseCode,
      courseName: slot.courseName,
      type: slot.componentType,
      groupNumber: slot.groupNumber,
      day: slot.day,
      startTime: slot.startTime,
      endTime: slot.endTime,
      room: slot.location || '',
    });
  }
  const week = DAYS.map((day) => ({
    day,
    sessions: (sessionsByDay.get(day) || []).sort((a, b) => a.startTime.localeCompare(b.startTime)),
  }));
  return {
    term: term ? { season: term.season, academicYear: term.academicYear } : null,
    status: 'Draft Proposal',
    totalCreditHours,
    daysOff: week.filter((d) => d.sessions.length === 0).map((d) => d.day),
    courses: courseEntriesMeta.map((c) => ({
      courseCode: c.code,
      courseName: c.name,
      creditHours: c.creditHours,
    })),
    week,
  };
}

/**
 * Generates an Auto-Builder schedule proposal for an advising student without reserving seats.
 */
export async function proposeAutoSchedule(
  studentIdentifier,
  {
    termId = null,
    includeSuggestedCourses = false,
    excludedSignatures = [],
    randomizeTieBreaks = false,
  } = {},
) {
  pruneExpiredProposals();
  const selection = await getDraftCourseSelection(studentIdentifier, { termId });
  if (!selection.term?.id) {
    throw new AppError('No academic term is available for auto-building.', 404);
  }
  if (selection.schedule.id && !selection.schedule.editable) {
    throw new AppError(
      `This schedule is "${selection.schedule.status}" and cannot be auto-built. Reopen it first.`,
      409,
    );
  }

  // Collect target courses: currently selected courses + unselected mandatory candidates that fit allowance.
  const targetCourses = new Map();
  let usedHours = 0;

  for (const c of selection.schedule.selectedCourses || []) {
    targetCourses.set(c.courseId, {
      courseId: c.courseId,
      code: c.code,
      name: c.name,
      creditHours: Number(c.creditHours) || 0,
      isMandatory: Boolean(c.isMandatory),
    });
    usedHours += Number(c.creditHours) || 0;
  }

  const maxAllowed = Number(selection.creditAllowance?.maxAllowedHours) || 0;
  for (const m of selection.mandatoryCandidates || []) {
    if (targetCourses.has(m.courseId) || m.pendingRemoval) continue;
    const hrs = Number(m.creditHours) || 0;
    if (usedHours + hrs <= maxAllowed) {
      targetCourses.set(m.courseId, {
        courseId: m.courseId,
        code: m.code,
        name: m.name,
        creditHours: hrs,
        isMandatory: true,
      });
      usedHours += hrs;
    }
  }

  // Optional toggle: also suggest additional eligible courses up to credit-hour allowance.
  if (includeSuggestedCourses) {
    for (const opt of selection.availableNonMandatoryCourses || []) {
      if (targetCourses.has(opt.courseId)) continue;
      const hrs = Number(opt.creditHours) || 0;
      if (usedHours + hrs <= maxAllowed) {
        targetCourses.set(opt.courseId, {
          courseId: opt.courseId,
          code: opt.code,
          name: opt.name,
          creditHours: hrs,
          isMandatory: false,
          suggested: true,
        });
        usedHours += hrs;
      }
    }
  }

  if (targetCourses.size === 0) {
    throw new AppError('No courses are selected or mandatory on this draft schedule yet.', 400);
  }

  const courseOids = [...targetCourses.keys()].map((id) => new mongoose.Types.ObjectId(id));
  const offerings = await CourseOffering.find({
    term: selection.term.id,
    course: { $in: courseOids },
    published: true,
  })
    .populate('course', 'code name creditHours')
    .lean();

  const offeringByCourseId = new Map(offerings.map((o) => [String(o.course._id), o]));
  const components = [];
  const warnings = [];
  const courseEntriesMeta = [];

  for (const courseInfo of targetCourses.values()) {
    const offering = offeringByCourseId.get(courseInfo.courseId);
    if (!offering) {
      warnings.push(`${courseInfo.code} has no published offering in ${selection.term.label}.`);
      continue;
    }
    courseEntriesMeta.push({
      courseId: courseInfo.courseId,
      offeringId: String(offering._id),
      code: courseInfo.code,
      name: courseInfo.name,
      creditHours: courseInfo.creditHours,
      isMandatory: courseInfo.isMandatory,
      suggested: Boolean(courseInfo.suggested),
    });

    for (const type of ['lecture', 'tutorial', 'lab']) {
      const typeSlots = (offering.slots || []).filter((s) => s.componentType === type);
      if (typeSlots.length === 0) continue;
      components.push({
        offeringId: String(offering._id),
        courseCode: courseInfo.code,
        courseName: courseInfo.name,
        componentType: type,
        candidates: typeSlots.map((s) => ({
          slotId: String(s._id),
          day: s.day,
          startTime: s.startTime,
          endTime: s.endTime,
          groupNumber: s.groupNumber || '',
          location: s.location || '',
          capacity: Number(s.capacity) || 0,
          remaining: Math.max(0, (Number(s.capacity) || 0) - (Number(s.assignedStudentsCount) || 0)),
        })),
      });
    }
  }

  const preferences = selection.schedulingPreferences?.preferences || [];
  const solved = solveAutoSchedule({
    components,
    preferences,
    excludedSignatures,
    randomizeTieBreaks,
  });

  const combinedWarnings = [...warnings, ...(solved.warnings || [])];
  const totalCreditHours = courseEntriesMeta.reduce((sum, item) => sum + item.creditHours, 0);
  const proposalId = crypto.randomUUID();

  const availableOptions = {};
  for (const comp of components) {
    availableOptions[`${comp.offeringId}:${comp.componentType}`] = comp.candidates.filter((c) => c.remaining > 0);
  }

  // Map assignments by offeringId
  const slotsByOffering = new Map();
  for (const slot of solved.slots) {
    const arr = slotsByOffering.get(slot.offeringId) || [];
    arr.push(slot);
    slotsByOffering.set(slot.offeringId, arr);
  }

  const assignments = courseEntriesMeta.map((meta) => ({
    ...meta,
    slots: slotsByOffering.get(meta.offeringId) || [],
  }));

  proposals.set(proposalId, {
    proposalId,
    studentProfileId: selection.student.id,
    studentUserId: selection.student.userId,
    student: selection.student,
    term: selection.term,
    termId: selection.term.id,
    preferences,
    courseEntriesMeta,
    totalCreditHours,
    maxAllowedHours: maxAllowed,
    warnings: combinedWarnings,
    availableOptions,
    signature: solved.signature,
    complete: solved.complete,
    assignments,
    slots: solved.slots,
    createdAt: Date.now(),
    accepted: false,
  });

  return {
    proposalId,
    student: selection.student,
    term: selection.term,
    complete: solved.complete && warnings.length === 0,
    signature: solved.signature,
    matchScore: solved.matchScore,
    preferenceResults: solved.preferenceResults,
    metrics: solved.metrics,
    totalCreditHours,
    maxAllowedHours: maxAllowed,
    assignments,
    availableOptions,
    calendarPreview: buildWeeklyPreview(solved.slots, selection.term, totalCreditHours, courseEntriesMeta),
    warnings: combinedWarnings,
  };
}

/**
 * Moves a slot inside an unaccepted Auto-Builder proposal to another open slot
 * of the same (offeringId, componentType), checking clashes & recalculating
 * the preference score dynamically without reserving DB seats yet.
 */
export async function moveAutoScheduleSlot(studentIdentifier, { proposalId, offeringId, componentType, targetSlotId }) {
  pruneExpiredProposals();
  const selection = await getDraftCourseSelection(studentIdentifier);
  const proposal = proposals.get(String(proposalId || '').trim());

  if (!proposal || proposal.studentProfileId !== selection.student.id) {
    throw new AppError('Proposal not found or expired. Generate a new schedule proposal.', 404);
  }
  if (proposal.accepted) {
    throw new AppError('This proposal has already been accepted.', 409);
  }

  const key = `${String(offeringId || '')}:${String(componentType || '')}`;
  const candidates = proposal.availableOptions?.[key] || [];
  const chosenMeta = proposal.courseEntriesMeta.find((c) => c.offeringId === String(offeringId));
  if (!chosenMeta || candidates.length === 0) {
    throw new AppError('Course component not found in this proposal.', 404);
  }

  // Re-verify fresh capacity in DB so full slots cannot be selected.
  const offeringDoc = await CourseOffering.findOne({ _id: offeringId, published: true }).lean();
  const dbSlot = (offeringDoc?.slots || []).find(
    (s) => String(s._id) === String(targetSlotId) && s.componentType === componentType,
  );
  if (!dbSlot) {
    throw new AppError('Target slot not found in this published offering.', 404);
  }
  const remaining = Math.max(0, (Number(dbSlot.capacity) || 0) - (Number(dbSlot.assignedStudentsCount) || 0));
  if (remaining <= 0) {
    throw new AppError(`${chosenMeta.code} ${componentType} (${dbSlot.groupNumber || dbSlot.day}) has no seats left.`, 409);
  }

  const replacementSlot = {
    slotId: String(dbSlot._id),
    day: dbSlot.day,
    startTime: dbSlot.startTime,
    endTime: dbSlot.endTime,
    groupNumber: dbSlot.groupNumber || '',
    location: dbSlot.location || '',
    capacity: Number(dbSlot.capacity) || 0,
    remaining,
    offeringId: String(offeringId),
    courseCode: chosenMeta.code,
    courseName: chosenMeta.name,
    componentType,
  };

  // Enforce no timetable clashes against all other slots in the proposal.
  const otherSlots = proposal.slots.filter(
    (s) => !(s.offeringId === replacementSlot.offeringId && s.componentType === replacementSlot.componentType),
  );
  const clash = otherSlots.find((s) => slotsClash(s, replacementSlot));
  if (clash) {
    throw new AppError(
      `Cannot move ${chosenMeta.code} ${componentType} to ${replacementSlot.day} ${replacementSlot.startTime}–${replacementSlot.endTime}: clashes with ${clash.courseCode} ${clash.componentType}.`,
      409,
    );
  }

  const nextSlots = [...otherSlots, replacementSlot];
  const scored = scoreScheduleProposal(nextSlots, proposal.preferences);
  const nextSignature = [...nextSlots].map((s) => `${s.offeringId}:${s.slotId}`).sort().join('|');

  const slotsByOffering = new Map();
  for (const slot of nextSlots) {
    const arr = slotsByOffering.get(slot.offeringId) || [];
    arr.push(slot);
    slotsByOffering.set(slot.offeringId, arr);
  }
  const nextAssignments = proposal.courseEntriesMeta.map((meta) => ({
    ...meta,
    slots: slotsByOffering.get(meta.offeringId) || [],
  }));

  proposal.slots = nextSlots;
  proposal.assignments = nextAssignments;
  proposal.signature = nextSignature;
  proposal.createdAt = Date.now();

  return {
    proposalId: proposal.proposalId,
    student: proposal.student,
    term: proposal.term,
    complete: proposal.complete,
    signature: nextSignature,
    matchScore: scored.matchScore,
    preferenceResults: scored.preferenceResults,
    metrics: scored.metrics,
    totalCreditHours: proposal.totalCreditHours,
    maxAllowedHours: proposal.maxAllowedHours,
    assignments: nextAssignments,
    availableOptions: proposal.availableOptions,
    calendarPreview: buildWeeklyPreview(nextSlots, proposal.term, proposal.totalCreditHours, proposal.courseEntriesMeta),
    warnings: proposal.warnings,
  };
}

/**
 * Atomically accepts an Auto-Builder proposal, reserving seats with conditional
 * findOneAndUpdate and validating the resulting schedule with `validateSchedule`.
 */
export async function acceptAutoScheduleProposal(studentIdentifier, proposalId, actorId = null) {
  pruneExpiredProposals();
  const selection = await getDraftCourseSelection(studentIdentifier);
  const proposal = proposals.get(String(proposalId || '').trim());

  if (!proposal || proposal.studentProfileId !== selection.student.id) {
    throw new AppError('Proposal not found or expired. Generate a new schedule proposal.', 404);
  }
  if (proposal.accepted) {
    throw new AppError('This proposal has already been accepted.', 409);
  }
  if (proposal.slots.length === 0) {
    throw new AppError('Proposal has no assignable slots.', 400);
  }

  // Ensure a draft schedule exists if none had been opened yet.
  if (!selection.schedule.id) {
    await createOpenDraft(studentIdentifier, proposal.termId, actorId);
  }

  const profile = await StudentProfile.findById(selection.student.id).populate('user', 'fullName email role').lean();
  const schedule = await Schedule.findOne({
    student: profile._id,
    term: proposal.termId,
    status: { $in: SCHEDULE_STATUSES },
  })
    .sort({ updatedAt: -1 })
    .lean();

  if (!schedule || schedule.status !== SCHEDULE_STATUS.DRAFT) {
    throw new AppError('The draft schedule is locked or missing and cannot accept a proposal.', 409);
  }

  // Track already-held seats so re-keeping an unchanged seat does not increment capacity twice.
  const currentlyHeldKeys = new Set();
  const currentlyHeldPairs = [];
  for (const entry of schedule.entries || []) {
    for (const sId of entry.assignedSlots || []) {
      const k = `${String(entry.courseOffering)}:${String(sId)}`;
      currentlyHeldKeys.add(k);
      currentlyHeldPairs.push({ offeringId: entry.courseOffering, slotId: sId, key: k });
    }
  }

  const desiredKeys = new Set(proposal.slots.map((s) => `${s.offeringId}:${s.slotId}`));
  const toReserve = proposal.slots.filter((s) => !currentlyHeldKeys.has(`${s.offeringId}:${s.slotId}`));
  const toRelease = currentlyHeldPairs.filter((pair) => !desiredKeys.has(pair.key));

  // Mark accepted optimistically only after seat reservation succeeds; prevent concurrent double-accept.
  proposal.accepted = true;
  const newlyReserved = [];

  try {
    for (const slot of toReserve) {
      const offeringOid = new mongoose.Types.ObjectId(slot.offeringId);
      const slotOid = new mongoose.Types.ObjectId(slot.slotId);
      const ok = await reserveSeatAtomic(offeringOid, slotOid);
      if (!ok) {
        throw new AppError(
          `${slot.courseCode} ${slot.componentType} (${slot.groupNumber || slot.day} ${slot.startTime}–${slot.endTime}) has no seats left. Re-generate a new proposal.`,
          409,
        );
      }
      newlyReserved.push({ offeringOid, slotOid });
    }

    const newEntries = proposal.assignments.map((item) => ({
      courseOffering: new mongoose.Types.ObjectId(item.offeringId),
      isMandatory: Boolean(item.isMandatory),
      assignedSlots: item.slots.map((s) => new mongoose.Types.ObjectId(s.slotId)),
    }));
    const mandatoryIds = proposal.assignments
      .filter((item) => item.isMandatory)
      .map((item) => new mongoose.Types.ObjectId(item.courseId));

    const versionFilter = schedule.__v === undefined ? { $exists: false } : schedule.__v;
    const updatedSchedule = await Schedule.findOneAndUpdate(
      { _id: schedule._id, status: SCHEDULE_STATUS.DRAFT, __v: versionFilter },
      { $set: { entries: newEntries, mandatoryCourses: mandatoryIds }, $inc: { __v: 1 } },
      { new: true },
    ).lean();

    if (!updatedSchedule) {
      throw new AppError('The draft schedule was modified concurrently. Please re-run Auto-Builder.', 409);
    }

    // Release previously held seats that are no longer part of the accepted schedule.
    for (const oldPair of toRelease) {
      await releaseSeatAtomic(oldPair.offeringId, oldPair.slotId);
    }

    const validation = await validateSchedule({ schedule: updatedSchedule, profile, user: profile.user });
    return {
      proposalId: proposal.proposalId,
      scheduleId: String(updatedSchedule._id),
      acceptedSlotsCount: proposal.slots.length,
      validation,
    };
  } catch (error) {
    proposal.accepted = false;
    for (const rev of newlyReserved) {
      await releaseSeatAtomic(rev.offeringOid, rev.slotOid);
    }
    throw error;
  }
}
