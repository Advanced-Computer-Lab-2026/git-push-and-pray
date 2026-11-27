import mongoose from 'mongoose';
import Notification from '../models/Notification.js';
import ExtraHoursRequest from '../models/ExtraHoursRequest.js';
import ExitExamRequest from '../models/ExitExamRequest.js';
import GraduationPlan from '../models/GraduationPlan.js';
import Schedule from '../models/Schedule.js';
import SlotChangeRequest from '../models/SlotChangeRequest.js';
import StudentProfile from '../models/StudentProfile.js';
import StudentSchedule from '../models/StudentSchedule.js';
import User from '../models/User.js';
import { NOTIFICATION_EVENT_DEFINITIONS } from '../constants/notificationEvents.js';
import { AppError } from '../utils/AppError.js';

/**
 * Notification Service (Requirement 5)
 *
 * Educational note:
 * Other features (advisor assignment, schedule publishing, swap approvals...) need to
 * *create* notifications, but they should not know how the Notification model works.
 * They just call these helpers, e.g.:
 *
 *   import { createNotification } from '../services/notificationService.js';
 *   await createNotification({
 *     recipient: student._id,
 *     title: 'Advisor assigned',
 *     message: 'Dr. Sherif is now your advisor.',
 *     category: 'advising',
 *     link: '/settings',
 *   });
 */

/** Creates one notification for one user. */
export async function createNotification({
  recipient,
  title,
  message,
  category = 'system',
  link = null,
  eventType = null,
  metadata = null,
}) {
  return Notification.create({ recipient, title, message, category, link, eventType, metadata });
}

/**
 * Creates the same notification for many users in one database round-trip
 * (e.g. "Schedules published" for every student). insertMany is much cheaper than
 * calling createNotification() in a loop.
 */
export async function createNotifications(
  recipients,
  { title, message, category = 'system', link = null, eventType = null, metadata = null },
) {
  const documents = recipients.map((recipient) => ({
    recipient,
    title,
    message,
    category,
    link,
    eventType,
    metadata,
  }));
  return Notification.insertMany(documents);
}

async function ownsResource(resourceScope, recipientId, resourceId) {
  if (resourceScope === 'student-schedule') {
    return Boolean(await StudentSchedule.exists({ _id: resourceId, student: recipientId }));
  }

  if (resourceScope === 'extra-hours-request') {
    return Boolean(await ExtraHoursRequest.exists({ _id: resourceId, student: recipientId }));
  }

  if (resourceScope === 'slot-change-request') {
    return Boolean(await SlotChangeRequest.exists({ _id: resourceId, student: recipientId }));
  }

  if (resourceScope === 'advisor-graduation-plan') {
    return Boolean(await GraduationPlan.exists({ _id: resourceId, advisor: recipientId }));
  }

  const profile = await StudentProfile.findOne({ user: recipientId }).select('_id').lean();
  if (!profile) return false;

  if (resourceScope === 'advising-schedule') {
    return Boolean(await Schedule.exists({ _id: resourceId, student: profile._id }));
  }
  if (resourceScope === 'graduation-plan') {
    return Boolean(await GraduationPlan.exists({ _id: resourceId, student: profile._id }));
  }
  if (resourceScope === 'exit-exam-request') {
    return Boolean(await ExitExamRequest.exists({ _id: resourceId, student: profile._id }));
  }

  throw new AppError('Notification event has an unsupported resource scope.', 500);
}

/**
 * Creates a typed, internally linked notification only when the recipient role and
 * the resource's stored owner both match the event definition.
 */
async function dispatchTypedNotification({ eventType, recipientId, resourceId }) {
  const definition = NOTIFICATION_EVENT_DEFINITIONS[eventType];
  if (!definition) throw new AppError('Unsupported notification event.', 400);
  if (!mongoose.isObjectIdOrHexString(recipientId)) {
    throw new AppError('Notification recipient ID is invalid.', 400);
  }
  if (!mongoose.isObjectIdOrHexString(resourceId)) {
    throw new AppError('Notification resource ID is invalid.', 400);
  }

  const recipient = await User.findById(recipientId).select('role').lean();
  if (!recipient) throw new AppError('Notification recipient was not found.', 404);
  if (recipient.role !== definition.recipientRole) {
    throw new AppError('This notification event is not valid for the recipient role.', 403);
  }
  if (!(await ownsResource(definition.resourceScope, recipientId, resourceId))) {
    throw new AppError('Notification resource was not found for this student.', 404);
  }

  const link = `${definition.route}?${definition.queryParam}=${encodeURIComponent(String(resourceId))}`;
  return createNotification({
    recipient: recipientId,
    title: definition.title,
    message: definition.message,
    category: definition.category,
    eventType,
    link,
  });
}

export const dispatchStudentNotification = dispatchTypedNotification;
export const dispatchAdvisorNotification = dispatchTypedNotification;

/**
 * Same checks as dispatchTypedNotification, but a failure is logged and returns null so a
 * notification problem can never fail or undo the decision, payment or request that caused it.
 */
export async function safeDispatchNotification(payload) {
  try {
    return await dispatchTypedNotification(payload);
  } catch (error) {
    console.error(`[notifications] Could not send "${payload?.eventType}":`, error.message);
    return null;
  }
}
