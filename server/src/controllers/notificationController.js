import mongoose from 'mongoose';
import Notification from '../models/Notification.js';

/**
 * Notification Controller (Requirement 5)
 *
 * Every handler identifies the owner through `req.user._id`, which the `authenticate`
 * middleware extracted from the verified JWT. We NEVER accept a user id from the URL
 * or body, so one user cannot read or change another user's notifications.
 */

// Single source of truth for the badge number, reused by every handler below.
const countUnread = (userId) => Notification.countDocuments({ recipient: userId, isRead: false });

/**
 * GET /api/notifications
 * Returns the newest notifications plus the TOTAL unread count.
 */
export async function getNotifications(req, res, next) {
  try {
    const userId = req.user._id;

    // Cap the page size so a user with thousands of notifications cannot make one huge response.
    const requestedLimit = Number.parseInt(req.query.limit, 10);
    const limit = Number.isNaN(requestedLimit) ? 50 : Math.min(Math.max(requestedLimit, 1), 100);

    // The two queries are independent, so run them in parallel instead of one after the other.
    const [notifications, unreadCount] = await Promise.all([
      Notification.find({ recipient: userId }).sort({ createdAt: -1 }).limit(limit).lean(),
      // Counted separately from the list: the badge must show ALL unread items,
      // even those older than the 'limit' newest ones returned above.
      countUnread(userId),
    ]);

    return res.status(200).json({ success: true, notifications, unreadCount });
  } catch (error) {
    return next(error);
  }
}

/**
 * PATCH /api/notifications/:id/read
 * Sets one notification's read state.
 *
 * Body (optional): { "isRead": true | false }
 *  - If provided, that exact state is applied (safe to repeat: double clicks or a stale UI
 *    can never flip it the wrong way).
 *  - If omitted, the current state is toggled.
 */
export async function setNotificationReadStatus(req, res, next) {
  try {
    const { id } = req.params;

    // Without this check, a malformed id makes Mongoose throw a CastError and the user sees a 500.
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ success: false, message: 'Invalid notification id.' });
    }

    const notification = await Notification.findById(id);
    if (!notification) {
      return res.status(404).json({ success: false, message: 'Notification not found.' });
    }

    // Ownership check: stored ObjectIds must be compared as strings, not with ===.
    if (notification.recipient.toString() !== req.user._id.toString()) {
      return res.status(403).json({
        success: false,
        message: 'Access restricted: you may only modify your own notifications.',
      });
    }

    // Express 5 leaves req.body undefined when no body was sent, hence the optional chaining.
    const nextIsRead =
      typeof req.body?.isRead === 'boolean' ? req.body.isRead : !notification.isRead;

    notification.isRead = nextIsRead;
    // Keep readAt consistent with isRead: set when read, cleared when marked unread again.
    notification.readAt = nextIsRead ? new Date() : null;
    await notification.save();

    // Return the fresh badge number so the client never has to guess it.
    const unreadCount = await countUnread(req.user._id);

    return res.status(200).json({ success: true, notification, unreadCount });
  } catch (error) {
    return next(error);
  }
}

/**
 * PATCH /api/notifications/mark-all-read
 * Marks every unread notification of the logged-in user as read in a single query.
 */
export async function markAllNotificationsRead(req, res, next) {
  try {
    // The filter includes `recipient`, so this can only ever touch the caller's own documents.
    const result = await Notification.updateMany(
      { recipient: req.user._id, isRead: false },
      { $set: { isRead: true, readAt: new Date() } }
    );

    return res.status(200).json({
      success: true,
      modifiedCount: result.modifiedCount,
      unreadCount: 0,
    });
  } catch (error) {
    return next(error);
  }
}