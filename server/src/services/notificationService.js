import Notification from '../models/Notification.js';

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
}) {
  return Notification.create({ recipient, title, message, category, link });
}

/**
 * Creates the same notification for many users in one database round-trip
 * (e.g. "Schedules published" for every student). insertMany is much cheaper than
 * calling createNotification() in a loop.
 */
export async function createNotifications(recipients, { title, message, category = 'system', link = null }) {
  const documents = recipients.map((recipient) => ({ recipient, title, message, category, link }));
  return Notification.insertMany(documents);
}