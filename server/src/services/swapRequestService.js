import AcademicTerm from '../models/AcademicTerm.js';
import StandardScheduleGroup from '../models/StandardScheduleGroup.js';
import StudentProfile from '../models/StudentProfile.js';
import StudentSchedule from '../models/StudentSchedule.js';
import SwapRequest from '../models/SwapRequest.js';
import { SWAP_REQUEST_STATUS } from '../constants/swap.js';
import { AppError } from '../utils/AppError.js';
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
