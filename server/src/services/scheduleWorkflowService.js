import mongoose from 'mongoose';
import AcademicTerm from '../models/AcademicTerm.js';
import CourseOffering from '../models/CourseOffering.js';
import Schedule from '../models/Schedule.js';
import StudentProfile from '../models/StudentProfile.js';
import StudentSchedule from '../models/StudentSchedule.js';
import User from '../models/User.js';
import { REOPEN_REASON_MAX_LENGTH, SCHEDULE_STATUS, SCHEDULE_STATUSES } from '../constants/scheduleStatus.js';
import { AppError } from '../utils/AppError.js';
import { ROLES } from '../constants/roles.js';
import { NOTIFICATION_EVENT_TYPES } from '../constants/notificationEvents.js';
import { validateSchedule } from './scheduleValidationService.js';
import { recordWorkflowAction } from './workflowStatusService.js';
import { recordScheduleActivity } from './scheduleActivityHistoryService.js';
import { dispatchStudentNotification } from './notificationService.js';

// Reqs 79-82: validation view and the draft -> ready -> processed -> (reopen) draft lifecycle.

// Name of the status the student-facing copy (StudentSchedule) uses for each Schedule status.
const STUDENT_COPY_STATUS = {
  [SCHEDULE_STATUS.DRAFT]: 'Draft', // hidden from the student
  [SCHEDULE_STATUS.READY]: 'Ready for Student Review',
  [SCHEDULE_STATUS.PROCESSED]: 'Processed',
};

const conflict = (message, data) => Object.assign(new AppError(message, 409), { data });

async function loadTarget(studentId, termId) {
  if (termId && !mongoose.isObjectIdOrHexString(termId)) throw new AppError('Invalid term ID.', 400);
  if (!/^[0-9a-fA-F]{24}$/.test(String(studentId))) throw new AppError('Invalid student ID.', 400);
  const [user, profile] = await Promise.all([
    User.findById(studentId).select('fullName email role').lean(),
    StudentProfile.findOne({ user: studentId }).lean(),
  ]);
  if (!user || !profile) throw new AppError('Student not found.', 404);
  const schedule = await Schedule.findOne({ student: profile._id, status: { $in: SCHEDULE_STATUSES }, ...(termId ? { term: termId } : {}) })
    .sort({ updatedAt: -1 })
    .lean();
  if (!schedule) throw new AppError('This student has no draft schedule.', 404);
  return { user, profile, schedule };
}

// Req 81: processing is blocked while a slot-change request is pending or an extra-hours approval/payment
// choice is unresolved. Requests of reqs 83-90 do not exist yet, so the collections are checked only if present;
// the student's profile (pending request types, workflow status) is always checked.
const REQUEST_COLLECTIONS = [
  { kind: 'slot_change', label: 'slot-change request', collection: 'slotchangerequests' },
  { kind: 'extra_hours', label: 'extra-hours approval/payment choice', collection: 'extrahoursrequests' },
];
const PROFILE_BLOCKS = [
  { kind: 'slot_change', type: 'Slot Change', label: 'slot-change request' },
  { kind: 'extra_hours', type: 'Extra Hours', label: 'extra-hours approval/payment choice' },
];

export async function checkPendingRequests(profile) {
  const checks = [];
  for (const { kind, type, label } of PROFILE_BLOCKS) {
    checks.push({
      source: 'student profile (pending request types)',
      kind,
      pending: (profile.pendingRequestTypes || []).includes(type),
      message: `Pending ${label}.`,
    });
  }
  checks.push({
    source: 'student profile (workflow status)',
    kind: 'workflow',
    pending: ['Change Request Pending', 'Awaiting Payment Choice'].includes(profile.workflowStatus),
    message: `Workflow status is "${profile.workflowStatus}".`,
  });

  const existing = new Set((await mongoose.connection.db.listCollections({}, { nameOnly: true }).toArray()).map((item) => item.name));
  const missing = [];
  for (const { kind, label, collection } of REQUEST_COLLECTIONS) {
    if (!existing.has(collection)) {
      missing.push(collection);
      continue;
    }
    const count = await mongoose.connection.db.collection(collection).countDocuments({
      $or: [{ student: profile._id }, { studentProfile: profile._id }, { student: profile.user }],
      status: /^(pending|awaiting)/i,
    });
    checks.push({ source: collection, kind, pending: count > 0, message: `${count} pending ${label}(s).` });
  }

  return {
    blocked: checks.some((check) => check.pending),
    checks: checks.filter((check) => check.pending),
    note: missing.length
      ? `Collections not found (requests of reqs 83-90 are not built yet), treated as none: ${missing.join(', ')}.`
      : null,
  };
}

const presentSchedule = (schedule) => ({
  id: String(schedule._id),
  status: schedule.status,
  reopenReason: schedule.reopenReason ?? null,
  readyAt: schedule.readyAt ?? null,
  processedAt: schedule.processedAt ?? null,
  reopenedAt: schedule.reopenedAt ?? null,
  slotChangeRequestsOpen: Boolean(schedule.slotChangeRequestsOpen),
});

async function buildView({ user, profile, schedule }) {
  const [validation, requests] = await Promise.all([
    validateSchedule({ schedule, profile, user }),
    checkPendingRequests(profile),
  ]);
  return {
    student: { id: String(user._id), fullName: user.fullName, email: user.email },
    schedule: presentSchedule(schedule),
    validation,
    requests,
  };
}

// Req 79
export async function getValidation(studentId, termId) {
  return buildView(await loadTarget(studentId, termId));
}

const versionFilter = (schedule, status) => ({
  _id: schedule._id,
  status,
  __v: schedule.__v === undefined ? { $exists: false } : schedule.__v,
});

// Atomic status change: only succeeds if the schedule still has the status and version that were validated.
async function changeStatus(schedule, from, to, actorId, extra = {}, incrementActivityVersion = false) {
  const now = new Date();
  const updated = await Schedule.findOneAndUpdate(
    versionFilter(schedule, from),
    {
      $set: { status: to, statusChangedAt: now, statusChangedBy: actorId || undefined, ...extra },
      $inc: { __v: 1, ...(incrementActivityVersion ? { activityVersion: 1 } : {}) },
    },
    { new: true },
  ).lean();
  if (!updated) throw conflict('The schedule was changed by someone else. Refresh and try again.');
  return updated;
}

// Keeps the student-facing copy (read by the student schedule endpoints) in step with the status.
async function syncStudentCopy({ user, profile, schedule }, status) {
  const term = await AcademicTerm.findById(schedule.term).lean();
  const offerings = await CourseOffering.find({ _id: { $in: schedule.entries.map((entry) => entry.courseOffering) } })
    .populate('course', 'code name creditHours')
    .populate('instructors', 'fullName')
    .lean();
  const byId = new Map(offerings.map((offering) => [String(offering._id), offering]));
  const courses = schedule.entries
    .map((entry) => {
      const offering = byId.get(String(entry.courseOffering));
      if (!offering?.course) return null;
      const held = new Set((entry.assignedSlots || []).map(String));
      const instructor = (offering.instructors || []).map((person) => person.fullName).filter(Boolean).join(', ');
      return {
        courseCode: offering.course.code,
        courseName: offering.course.name,
        creditHours: offering.course.creditHours ?? 0,
        slots: offering.slots
          .filter((slot) => held.has(String(slot._id)))
          .map((slot) => ({
            type: slot.componentType,
            groupNumber: slot.groupNumber,
            day: slot.day,
            startTime: slot.startTime,
            endTime: slot.endTime,
            room: slot.location,
            instructor,
          })),
      };
    })
    .filter(Boolean);

  await StudentSchedule.findOneAndUpdate(
    { studentProfile: profile._id, termId: schedule.term },
    {
      student: user._id,
      studentProfile: profile._id,
      term: { academicYear: term?.academicYear ?? '', season: term?.season ?? 'Spring' },
      termId: schedule.term,
      groupNumber: 'Advising',
      status: STUDENT_COPY_STATUS[status],
      courses,
    },
    { upsert: true, setDefaultsOnInsert: true },
  );
}

// Req 6 status of the student follows the schedule. Steps that do not fit the student's current workflow
// status (409) are skipped, any other error is raised.
async function recordWorkflow(profile, schedule, actions, actorId) {
  for (const action of actions) {
    try {
      await recordWorkflowAction(profile._id, action, { term: schedule.term, actor: actorId || null });
    } catch (error) {
      if (!(error instanceof AppError) || error.statusCode !== 409) throw error;
    }
  }
}

async function notifyAdvisingStudent(target, eventType, scheduleId) {
  if (target.user.role !== ROLES.ADVISING_STUDENT) return;
  await dispatchStudentNotification({
    eventType,
    recipientId: target.user._id,
    resourceId: scheduleId,
  });
}

const wrongStatus = (action, status) =>
  conflict(`Cannot ${action}: the schedule is "${status}".`);

// Req 80
export async function markReady(studentId, actorId, termId) {
  const target = await loadTarget(studentId, termId);
  if (target.schedule.status !== SCHEDULE_STATUS.DRAFT) {
    throw wrongStatus('mark it ready for student review (only a draft can be)', target.schedule.status);
  }
  const view = await buildView(target);
  if (!view.validation.valid) {
    throw conflict('The schedule has blocking issues and cannot be marked ready.', view);
  }

  const updated = await changeStatus(target.schedule, SCHEDULE_STATUS.DRAFT, SCHEDULE_STATUS.READY, actorId, {
    readyAt: new Date(),
    slotChangeRequestsOpen: true, // enables pre-processing slot-change requests (not built yet)
  });
  await syncStudentCopy(target, SCHEDULE_STATUS.READY);
  await recordWorkflow(target.profile, updated, ['draft_started', 'draft_ready_for_review'], actorId);
  await notifyAdvisingStudent(
    target,
    NOTIFICATION_EVENT_TYPES.SCHEDULE_READY_FOR_REVIEW,
    updated._id,
  );
  return buildView({ ...target, schedule: updated });
}

// Req 81
export async function processSchedule(studentId, actorId, termId) {
  const target = await loadTarget(studentId, termId);
  if (target.schedule.status !== SCHEDULE_STATUS.READY) {
    throw wrongStatus('process it (only a schedule that is ready for student review can be)', target.schedule.status);
  }
  const view = await buildView(target);
  if (!view.validation.valid) {
    throw conflict('The schedule has blocking issues and cannot be processed.', view);
  }
  if (view.requests.blocked) {
    const reasons = view.requests.checks.map((check) => check.message).join(' ');
    throw conflict(`Cannot process while requests are unresolved. ${reasons}`, view);
  }

  const updated = await changeStatus(target.schedule, SCHEDULE_STATUS.READY, SCHEDULE_STATUS.PROCESSED, actorId, {
    processedAt: new Date(),
    slotChangeRequestsOpen: false,
  }, true);
  await recordScheduleActivity({ target, schedule: updated, action: 'Processed', actorId });
  await syncStudentCopy(target, SCHEDULE_STATUS.PROCESSED);
  await recordWorkflow(
    target.profile,
    updated,
    ['submitted_for_approval', 'ready_to_process', 'processed'],
    actorId,
  );
  await notifyAdvisingStudent(target, NOTIFICATION_EVENT_TYPES.SCHEDULE_PROCESSED, updated._id);
  return buildView({ ...target, schedule: updated });
}

// Req 82
export async function reopenSchedule(studentId, reason, actorId, termId) {
  const text = typeof reason === 'string' ? reason.trim() : '';
  if (!text) throw new AppError('A reason is required to reopen a processed schedule.', 400);
  if (text.length > REOPEN_REASON_MAX_LENGTH) {
    throw new AppError(`The reason must be at most ${REOPEN_REASON_MAX_LENGTH} characters.`, 400);
  }

  const target = await loadTarget(studentId, termId);
  if (target.schedule.status !== SCHEDULE_STATUS.PROCESSED) {
    throw wrongStatus('reopen it (only a processed schedule can be)', target.schedule.status);
  }

  const updated = await changeStatus(target.schedule, SCHEDULE_STATUS.PROCESSED, SCHEDULE_STATUS.DRAFT, actorId, {
    reopenReason: text,
    reopenedAt: new Date(),
    slotChangeRequestsOpen: false,
  }, true);
  await recordScheduleActivity({
    target,
    schedule: updated,
    action: 'Reopened',
    actorId,
    reopeningReason: text,
  });
  await syncStudentCopy(target, SCHEDULE_STATUS.DRAFT);
  await recordWorkflow(target.profile, updated, ['reopened'], actorId);
  await notifyAdvisingStudent(target, NOTIFICATION_EVENT_TYPES.SCHEDULE_REOPENED, updated._id);
  return buildView({ ...target, schedule: updated });
}

// Req 81: for the slot-change request feature (reqs 83+): pre-processing requests are only allowed while the
// schedule is ready for student review.
export async function assertSlotChangeRequestsOpen(studentProfileId) {
  const schedule = await Schedule.findOne({ student: studentProfileId, status: { $in: SCHEDULE_STATUSES } })
    .sort({ updatedAt: -1 })
    .lean();
  if (!schedule || schedule.status !== SCHEDULE_STATUS.READY || !schedule.slotChangeRequestsOpen) {
    throw conflict('Slot-change requests are not open for this schedule.');
  }
  return schedule;
}
