import mongoose from 'mongoose';
import AcademicTerm from '../models/AcademicTerm.js';
import Schedule from '../models/Schedule.js';
import StandardScheduleGroup from '../models/StandardScheduleGroup.js';
import StudentProfile from '../models/StudentProfile.js';
import StudentSchedule from '../models/StudentSchedule.js';
import SwapRequest from '../models/SwapRequest.js';
import { SWAP_REQUEST_STATUS } from '../constants/swap.js';
import { AppError } from '../utils/AppError.js';
import { createNotification } from './notificationService.js';
import { recordWorkflowAction } from './workflowStatusService.js';
import {
  findProcessedScheduleForStudent,
} from './scheduleReadService.js';

/**
 * Requirements 35-39: whole-schedule swap requests between Normal Students.
 * Eligibility rules are shared with the Req 34 group search: standard published groups
 * of the same term whose registered course-code set exactly matches the student's.
 */

export const normalizeCourseCodes = (courses) =>
  [...new Set(
    (Array.isArray(courses) ? courses : [])
      .map((course) => String(course.courseCode ?? '').trim().toUpperCase())
      .filter(Boolean),
  )].sort();

export const haveSameCourseCodes = (left, right) =>
  left.length === right.length && left.every((code, index) => code === right[index]);

const publicSlots = (courses) =>
  (Array.isArray(courses) ? courses : []).map((course) => ({
    courseCode: course.courseCode,
    courseName: course.courseName,
    creditHours: course.creditHours,
    slots: (Array.isArray(course.slots) ? course.slots : []).map((slot) => ({
      type: slot.type,
      day: slot.day,
      startTime: slot.startTime,
      endTime: slot.endTime,
      room: slot.room,
      instructor: slot.instructor,
    })),
  }));

const conflict = (message, data) => Object.assign(new AppError(message, 409), { data });

export const swapDeadlineOf = (term) =>
  term?.dates?.normalSwapDeadline ? new Date(term.dates.normalSwapDeadline) : null;

const isPastDeadline = (deadline, now) => Boolean(deadline) && now > deadline;

/** Req 6 workflow steps tolerate out-of-order records (409); swap paths skip them safely. */
async function tryRecordAction(profileId, action, term, actor) {
  try {
    await recordWorkflowAction(profileId, action, { term: term || null, actor: actor || null });
  } catch (error) {
    if (!(error instanceof AppError) || error.statusCode !== 409) throw error;
  }
}

const transactionsUnsupported = (error) =>
  error?.code === 20 || /Transaction numbers are only allowed|replica set/i.test(String(error?.message ?? ''));

async function requireProcessedSchedule(studentId) {
  const schedule = await findProcessedScheduleForStudent(studentId);
  if (!schedule) throw conflict('You need a processed schedule before using whole-schedule swaps.');
  return schedule;
}

/**
 * Published standard groups of the schedule's term with the exact same course-code set
 * (and not the student's own group) - the eligible swap destinations (Reqs 34/35/36).
 */
export async function findEligibleDestinationGroups(schedule) {
  if (!schedule?.term?.academicYear || !schedule?.term?.season) return [];
  const subjects = normalizeCourseCodes(schedule.courses);
  if (subjects.length === 0) return [];

  const groups = await StandardScheduleGroup.find({
    'term.academicYear': schedule.term.academicYear,
    'term.season': schedule.term.season,
    published: true,
  }).lean();

  return groups.filter(
    (group) =>
      String(group.groupNumber) !== String(schedule.groupNumber) &&
      haveSameCourseCodes(subjects, normalizeCourseCodes(group.courses)),
  );
}

/** Flips Open requests whose term swap deadline has passed to Expired (Req 38/39 status rule). */
async function expireStaleRequests(requests) {
  const termCache = new Map();
  const expiredIds = [];
  for (const request of requests) {
    if (request.status !== SWAP_REQUEST_STATUS.OPEN) continue;
    const termKey = String(request.term);
    if (!termCache.has(termKey)) {
      termCache.set(termKey, await AcademicTerm.findById(request.term).lean());
    }
    const deadline = swapDeadlineOf(termCache.get(termKey));
    if (isPastDeadline(deadline, new Date())) {
      expiredIds.push(request._id);
    }
  }
  if (expiredIds.length === 0) return;

  await SwapRequest.updateMany(
    { _id: { $in: expiredIds }, status: SWAP_REQUEST_STATUS.OPEN },
    { $set: { status: SWAP_REQUEST_STATUS.EXPIRED, expiredAt: new Date() } },
  );
  for (const request of requests) {
    if (!expiredIds.some((id) => String(id) === String(request._id))) continue;
    await tryRecordAction(request.requesterProfile, 'swap_expired', request.term, null);
  }
}

const presentOwnRequest = (request, schedulesByGroup = new Map()) => ({
  id: String(request._id),
  role: 'requester',
  status: request.status,
  term: request.termLabel,
  currentGroupNumber: request.currentGroupNumber,
  currentSchedule: publicSlots(request.currentCourses),
  desiredGroups: (request.desiredGroups || []).map((groupNumber) => ({
    groupNumber,
    schedule: schedulesByGroup.get(String(groupNumber)) ?? null,
  })),
  completedFromGroup: request.completedFromGroup ?? null,
  movedToGroup: request.completedFromGroup ?? null,
  createdAt: request.createdAt,
  completedAt: request.completedAt ?? null,
  withdrawnAt: request.withdrawnAt ?? null,
  expiredAt: request.expiredAt ?? null,
});

const presentCompletedByMe = (request) => ({
  id: String(request._id),
  role: 'completer',
  status: request.status,
  term: request.termLabel,
  currentGroupNumber: request.completedFromGroup,
  currentSchedule: [],
  desiredGroups: [{ groupNumber: request.currentGroupNumber, schedule: publicSlots(request.currentCourses) }],
  completedFromGroup: request.completedFromGroup ?? null,
  movedToGroup: request.currentGroupNumber,
  createdAt: request.createdAt,
  completedAt: request.completedAt ?? null,
  withdrawnAt: null,
  expiredAt: null,
});

/**
 * Req 35 - submit a whole-schedule swap request.
 * The current group and schedule are auto-populated from the processed record; the
 * student only picks the desired group numbers. One active request per student.
 */
export async function createSwapRequest(studentId, { desiredGroups }) {
  const selections = [...new Set((Array.isArray(desiredGroups) ? desiredGroups : [])
    .map((group) => String(group ?? '').trim())
    .filter(Boolean))];
  if (selections.length === 0) {
    throw new AppError('Select at least one desired group number.', 400);
  }

  const schedule = await requireProcessedSchedule(studentId);
  const term = await AcademicTerm.findById(schedule.termId).lean();
  const deadline = swapDeadlineOf(term);
  if (isPastDeadline(deadline, new Date())) {
    throw conflict('The whole-schedule swap deadline for this term has passed.');
  }

  const existing = await SwapRequest.findOne({
    requester: studentId,
    status: SWAP_REQUEST_STATUS.OPEN,
  }).lean();
  if (existing) {
    await expireStaleRequests([existing]);
    const stillOpen = await SwapRequest.findById(existing._id).lean();
    if (stillOpen && stillOpen.status === SWAP_REQUEST_STATUS.OPEN) {
      throw conflict('You already have an active swap request. Withdraw it before opening a new one.');
    }
  }

  const eligible = await findEligibleDestinationGroups(schedule);
  const eligibleNumbers = new Set(eligible.map((group) => String(group.groupNumber)));
  const invalid = selections.filter((group) => !eligibleNumbers.has(group));
  if (invalid.length > 0) {
    throw new AppError(
      `Groups ${invalid.join(', ')} are not eligible swap destinations for your schedule.`,
      400,
    );
  }

  const profile = await StudentProfile.findOne({ user: studentId }).lean();
  if (!profile) throw new AppError('Student profile not found.', 404);

  let request;
  try {
    request = await SwapRequest.create({
      requester: studentId,
      requesterProfile: profile._id,
      term: schedule.termId,
      termLabel: schedule.term,
      desiredGroups: selections,
      currentGroupNumber: schedule.groupNumber,
      currentCourses: schedule.courses,
      courseCodes: normalizeCourseCodes(schedule.courses),
    });
  } catch (error) {
    if (error?.code === 11000) {
      throw conflict('You already have an active swap request. Withdraw it before opening a new one.');
    }
    throw error;
  }

  await tryRecordAction(profile._id, 'swap_requested', schedule.termId, studentId);
  return presentOwnRequest(request);
}

/**
 * Req 38 - the student's own swap requests (statuses Open/Completed/Withdrawn/Expired),
 * plus the requests the student completed for another student.
 */
export async function listMySwapRequests(studentId) {
  const mine = { $or: [{ requester: studentId }, { completedBy: studentId }] };
  const requests = await SwapRequest.find(mine).sort({ createdAt: -1 }).lean();
  await expireStaleRequests(requests.filter((request) => String(request.requester) === String(studentId)));
  const refreshed = await SwapRequest.find(mine).sort({ createdAt: -1 }).lean();

  const schedulesByGroup = new Map();
  const terms = new Set(
    refreshed.map((request) => JSON.stringify(request.termLabel)),
  );
  for (const label of terms) {
    const { academicYear, season } = JSON.parse(label);
    const groups = await StandardScheduleGroup.find({
      'term.academicYear': academicYear,
      'term.season': season,
    }).lean();
    for (const group of groups) {
      schedulesByGroup.set(String(group.groupNumber), publicSlots(group.courses));
    }
  }

  return refreshed.map((request) =>
    String(request.requester) === String(studentId)
      ? presentOwnRequest(request, schedulesByGroup)
      : presentCompletedByMe(request),
  );
}

/** Req 39 - withdraw an own Open request; other statuses cannot be withdrawn. */
export async function withdrawSwapRequest(studentId, requestId) {
  if (!mongoose.isObjectIdOrHexString(requestId)) throw new AppError('Invalid request id.', 400);

  const request = await SwapRequest.findById(requestId).lean();
  if (!request || String(request.requester) !== String(studentId)) {
    throw new AppError('Swap request not found.', 404);
  }
  if (request.status !== SWAP_REQUEST_STATUS.OPEN) {
    throw conflict(`A ${request.status.toLowerCase()} swap request cannot be withdrawn.`);
  }

  const term = await AcademicTerm.findById(request.term).lean();
  const deadline = swapDeadlineOf(term);
  if (isPastDeadline(deadline, new Date())) {
    await expireStaleRequests([request]);
    throw conflict('The swap deadline has passed; the request is now Expired and cannot be withdrawn.');
  }

  const updated = await SwapRequest.findOneAndUpdate(
    { _id: requestId, status: SWAP_REQUEST_STATUS.OPEN },
    { $set: { status: SWAP_REQUEST_STATUS.WITHDRAWN, withdrawnAt: new Date() } },
    { new: true },
  ).lean();
  if (!updated) throw conflict('The swap request was already completed or withdrawn.');

  await tryRecordAction(request.requesterProfile, 'swap_withdrawn', request.term, studentId);
  return presentOwnRequest(updated);
}

/**
 * Req 36 - open swap requests the viewer is eligible to complete, anonymously:
 * viewer's current group is among the request's desired groups, both students hold a
 * processed schedule in the same term with the exact same course-code set. The
 * requester's identity is never returned.
 */
export async function listOpenSwapRequestsForViewer(studentId) {
  const viewer = await findProcessedScheduleForStudent(studentId);
  if (!viewer) return [];
  const viewerCodes = normalizeCourseCodes(viewer.courses);
  if (viewerCodes.length === 0) return [];

  const candidates = await SwapRequest.find({
    status: SWAP_REQUEST_STATUS.OPEN,
    term: viewer.termId,
    desiredGroups: String(viewer.groupNumber),
    requester: { $ne: studentId },
  }).sort({ createdAt: -1 }).lean();
  await expireStaleRequests(candidates);

  const items = [];
  for (const request of candidates) {
    if (request.status !== SWAP_REQUEST_STATUS.OPEN) continue;
    const term = await AcademicTerm.findById(request.term).lean();
    if (isPastDeadline(swapDeadlineOf(term), new Date())) continue;
    if (!haveSameCourseCodes(viewerCodes, request.courseCodes)) continue;

    const requesterSchedule = await StudentSchedule.findOne({
      student: request.requester,
      status: 'Processed',
      termId: request.term,
    }).lean();
    if (!requesterSchedule) continue;
    if (String(requesterSchedule.groupNumber) !== String(request.currentGroupNumber)) continue;
    if (!haveSameCourseCodes(viewerCodes, normalizeCourseCodes(requesterSchedule.courses))) continue;

    items.push({
      id: String(request._id),
      term: request.termLabel,
      requesterGroupNumber: request.currentGroupNumber,
      requesterSchedule: publicSlots(requesterSchedule.courses),
      desiredGroups: request.desiredGroups,
      submittedAt: request.createdAt,
    });
  }
  return items;
}

/**
 * Req 37 - complete an eligible open swap request.
 * Re-checks the deadline, request status, desired-group membership, exact subject match,
 * term and both processed schedules immediately before completion, then exchanges the
 * two students' group assignments and every slot. The status flip is a compare-and-set,
 * so only the first valid completion can succeed; a failed exchange is rolled back.
 */
export async function completeSwapRequest(studentId, requestId) {
  if (!mongoose.isObjectIdOrHexString(requestId)) throw new AppError('Invalid request id.', 400);

  const request = await SwapRequest.findById(requestId).lean();
  if (!request) throw new AppError('Swap request not found.', 404);
  if (String(request.requester) === String(studentId)) {
    throw conflict('You cannot complete your own swap request.');
  }
  if (request.status !== SWAP_REQUEST_STATUS.OPEN) {
    throw conflict(`This swap request is ${request.status.toLowerCase()}.`);
  }

  const deadline = swapDeadlineOf(await AcademicTerm.findById(request.term).lean());
  if (isPastDeadline(deadline, new Date())) {
    await expireStaleRequests([request]);
    throw conflict('The swap deadline has passed; this request is now Expired.');
  }

  const desired = (request.desiredGroups || []).map(String);
  const viewer = await requireProcessedSchedule(studentId);
  if (!desired.includes(String(viewer.groupNumber))) {
    throw conflict('Your current group is not one of the desired groups of this request.');
  }
  if (String(viewer.termId) !== String(request.term)) {
    throw conflict('Your processed schedule belongs to a different term.');
  }
  const viewerCodes = normalizeCourseCodes(viewer.courses);
  if (!haveSameCourseCodes(viewerCodes, request.courseCodes)) {
    throw conflict('Your registered course set does not exactly match the requester\'s.');
  }

  const requesterSchedule = await StudentSchedule.findOne({
    student: request.requester,
    status: 'Processed',
    termId: request.term,
  }).lean();
  if (!requesterSchedule) {
    throw conflict('The requester no longer holds a processed schedule.');
  }
  if (String(requesterSchedule.groupNumber) !== String(request.currentGroupNumber)) {
    throw conflict('The requester\'s group changed since the request was submitted.');
  }
  if (!haveSameCourseCodes(viewerCodes, normalizeCourseCodes(requesterSchedule.courses))) {
    throw conflict('Your registered course set no longer exactly matches the requester\'s.');
  }

  const completerProfile = await StudentProfile.findOne({ user: studentId }).lean();
  const [requesterPlan, completerPlan] = await Promise.all([
    Schedule.findOne({ student: request.requesterProfile, term: request.term }).lean(),
    completerProfile ? Schedule.findOne({ student: completerProfile._id, term: request.term }).lean() : null,
  ]);

  const swapPair = [
    {
      doc: requesterSchedule,
      next: { groupNumber: viewer.groupNumber, courses: viewer.courses, template: viewer.template ?? null },
    },
    {
      doc: viewer,
      next: {
        groupNumber: request.currentGroupNumber,
        courses: requesterSchedule.courses,
        template: requesterSchedule.template ?? null,
      },
    },
  ];
  const planPair = requesterPlan && completerPlan
    ? [
        { doc: requesterPlan, next: { template: completerPlan.template ?? null, entries: completerPlan.entries } },
        { doc: completerPlan, next: { template: requesterPlan.template ?? null, entries: requesterPlan.entries } },
      ]
    : [];

  const exchange = async (session, done) => {
    const withSession = (options) => (session ? { ...options, session } : options);
    const claimed = await SwapRequest.findOneAndUpdate(
      { _id: requestId, status: SWAP_REQUEST_STATUS.OPEN },
      {
        $set: {
          status: SWAP_REQUEST_STATUS.COMPLETED,
          completedBy: studentId,
          completedByProfile: completerProfile?._id ?? null,
          completedFromGroup: viewer.groupNumber,
          completedAt: new Date(),
        },
      },
      withSession({ new: true }),
    ).lean();
    if (!claimed) throw conflict('This swap request was already completed by another student.');
    done.claimed = true;
    for (const { doc, next } of swapPair) {
      const updated = await StudentSchedule.findOneAndUpdate(
        { _id: doc._id, groupNumber: doc.groupNumber, status: 'Processed' },
        { $set: next },
        withSession({ new: true, runValidators: true }),
      );
      if (!updated) throw new AppError('The schedules changed during the swap.', 409);
      done.schedules.push(doc);
    }
    for (const { doc, next } of planPair) {
      await Schedule.updateOne({ _id: doc._id }, { $set: next }, withSession({}));
      done.plans.push(doc);
    }
    return claimed;
  };

  const undo = async (done) => {
    for (const plan of done.plans) {
      await Schedule.updateOne({ _id: plan._id }, { $set: { template: plan.template ?? null, entries: plan.entries } });
    }
    for (const doc of done.schedules) {
      await StudentSchedule.updateOne(
        { _id: doc._id },
        { $set: { groupNumber: doc.groupNumber, courses: doc.courses, template: doc.template ?? null } },
      );
    }
    if (done.claimed) {
      await SwapRequest.updateOne(
        { _id: requestId, status: SWAP_REQUEST_STATUS.COMPLETED, completedBy: studentId },
        { $set: { status: SWAP_REQUEST_STATUS.OPEN, completedBy: null, completedByProfile: null, completedFromGroup: null, completedAt: null } },
      );
    }
  };

  let claimed = null;
  let transactionsSupported = true;
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      claimed = await exchange(session, { claimed: false, schedules: [], plans: [] });
    });
  } catch (error) {
    if (!transactionsUnsupported(error)) {
      throw error instanceof AppError ? error : conflict('The swap could not be completed. Try again.');
    }
    transactionsSupported = false;
  } finally {
    await session.endSession();
  }

  if (!transactionsSupported) {
    const done = { claimed: false, schedules: [], plans: [] };
    try {
      claimed = await exchange(null, done);
    } catch (error) {
      await undo(done);
      throw error instanceof AppError ? error : conflict('The swap could not be completed. Try again.');
    }
  }
  await tryRecordAction(request.requesterProfile, 'swap_completed', request.term, studentId);
  const completerOpenRequest = await SwapRequest.findOneAndUpdate(
    { requester: studentId, status: SWAP_REQUEST_STATUS.OPEN },
    { $set: { status: SWAP_REQUEST_STATUS.WITHDRAWN, withdrawnAt: new Date() } },
    { new: true },
  ).lean();
  if (completerOpenRequest) {
    await tryRecordAction(completerOpenRequest.requesterProfile, 'swap_withdrawn', completerOpenRequest.term, studentId);
  }
  if (completerProfile) {
    await tryRecordAction(completerProfile._id, 'schedule_assigned', request.term, studentId);
  }

  try {
    await createNotification({
      recipient: request.requester,
      title: 'Swap completed',
      message: `Your whole-schedule swap was completed. You are now in group ${claimed.completedFromGroup}.`,
      category: 'schedule',
      link: '/my-schedule',
    });
    await createNotification({
      recipient: studentId,
      title: 'Swap completed',
      message: `You completed a whole-schedule swap and moved into group ${request.currentGroupNumber}.`,
      category: 'schedule',
      link: '/my-schedule',
    });
  } catch {
    // Notifications never block the swap itself.
  }

  return {
    id: String(claimed._id),
    status: claimed.status,
    yourNewGroupNumber: request.currentGroupNumber,
    requesterNewGroupNumber: claimed.completedFromGroup,
    completedAt: claimed.completedAt,
    withdrewYourOpenRequest: Boolean(completerOpenRequest),
  };
}
