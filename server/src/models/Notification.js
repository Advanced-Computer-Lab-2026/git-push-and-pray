import mongoose from 'mongoose';
import { NOTIFICATION_EVENT_TYPES } from '../constants/notificationEvents.js';

/**
 * Allowed notification categories.
 * Exported so other members' code (and the seed script) can reuse the same list
 * instead of hard-coding strings that could drift out of sync with this schema.
 */
export const NOTIFICATION_CATEGORIES = ['advising', 'schedule', 'system', 'academic'];

/**
 * Notification Model (Requirement 5)
 *
 * Educational note:
 * - Each document belongs to exactly ONE user ('recipient'). Every query in the
 *   controller filters by the logged-in user's id, which is what guarantees data isolation.
 * - 'isRead' + 'readAt' are stored together: the boolean is cheap to filter/count on,
 *   and the timestamp tells us *when* it was read (useful for audit/history later).
 */
const notificationSchema = new mongoose.Schema(
  {
    recipient: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      // No 'index: true' here on purpose: the compound indexes declared below both start
      // with 'recipient', so MongoDB can already use them for recipient-only lookups.
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    message: {
      type: String,
      required: true,
      trim: true,
      maxlength: 1000,
    },
    category: {
      type: String,
      enum: NOTIFICATION_CATEGORIES,
      default: 'system',
    },
    eventType: {
      type: String,
      enum: Object.values(NOTIFICATION_EVENT_TYPES),
      default: null,
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    isRead: {
      type: Boolean,
      default: false,
    },
    readAt: {
      type: Date,
      default: null,
    },
    link: {
      type: String,
      trim: true,
      default: null,
      // Security: the client navigates to this value when a notification is clicked.
      // Restricting it to internal paths ("/schedules") blocks "javascript:..." and
      // external "https://evil.example" links from ever being stored.
      validate: {
        validator: (value) => value == null || /^\/(?!\/)/.test(value),
        message: 'link must be an internal path that starts with a single "/"',
      },
    },
  },
  { timestamps: true } // adds createdAt / updatedAt automatically
);

// Powers the main query: "this user's notifications, newest first".
notificationSchema.index({ recipient: 1, createdAt: -1 });
// Powers the badge query: "how many unread notifications does this user have?".
notificationSchema.index({ recipient: 1, isRead: 1 });

export default mongoose.model('Notification', notificationSchema);