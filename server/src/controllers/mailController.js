import mongoose from 'mongoose';
import Mail from '../models/Mail.js';

/**
 * Mail Controller (Requirement 13)
 *
 * Enforces strict user isolation: each authenticated user can only view
 * and mark their own mail messages.
 */

// Build isolation filter for current user
const getUserMailFilter = (req) => {
  const userId = req.user?._id || req.user?.id;
  const userEmail = req.user?.email ? String(req.user.email).trim().toLowerCase() : null;

  const conditions = [];
  if (userId) {
    conditions.push({ 'recipient.user': userId });
  }
  if (userEmail) {
    conditions.push({ 'recipient.email': userEmail });
  }

  return conditions.length === 1 ? conditions[0] : { $or: conditions };
};

const countUnreadMails = (filter) => Mail.countDocuments({ ...filter, read: false });

/**
 * GET /api/mails
 * List all mails for current user, newest first, plus unread count.
 */
export async function getMails(req, res, next) {
  try {
    const filter = getUserMailFilter(req);
    const [mails, unreadCount] = await Promise.all([
      Mail.find(filter).sort({ sentAt: -1, createdAt: -1 }).lean(),
      countUnreadMails(filter),
    ]);

    return res.status(200).json({
      success: true,
      message: 'Mails retrieved successfully',
      unreadCount,
      mails,
      data: {
        mails,
        unreadCount,
      },
    });
  } catch (error) {
    return next(error);
  }
}

/**
 * GET /api/mails/unread-count
 * Quick count of unread mails for badge display.
 */
export async function getUnreadCount(req, res, next) {
  try {
    const filter = getUserMailFilter(req);
    const unreadCount = await countUnreadMails(filter);

    return res.status(200).json({
      success: true,
      unreadCount,
      data: { unreadCount },
    });
  } catch (error) {
    return next(error);
  }
}

/**
 * GET /api/mails/:id
 * Retrieve a single mail document, verifying ownership.
 */
export async function getMailById(req, res, next) {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ success: false, message: 'Invalid mail ID.' });
    }

    const mail = await Mail.findById(id);
    if (!mail) {
      return res.status(404).json({ success: false, message: 'Mail not found.' });
    }

    const currentUserId = (req.user?._id || req.user?.id)?.toString();
    const currentUserEmail = req.user?.email ? req.user.email.toLowerCase() : '';
    const recipientUserId = mail.recipient?.user?.toString();
    const recipientEmail = mail.recipient?.email ? mail.recipient.email.toLowerCase() : '';

    const isOwner =
      (recipientUserId && currentUserId && recipientUserId === currentUserId) ||
      (recipientEmail && currentUserEmail && recipientEmail === currentUserEmail);

    if (!isOwner) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: You can only view your own mails.',
      });
    }

    return res.status(200).json({
      success: true,
      message: 'Mail retrieved successfully',
      mail,
      data: mail,
    });
  } catch (error) {
    return next(error);
  }
}

/**
 * PATCH /api/mails/:id/read
 * Mark a single mail as read.
 */
export async function markMailRead(req, res, next) {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ success: false, message: 'Invalid mail ID.' });
    }

    const mail = await Mail.findById(id);
    if (!mail) {
      return res.status(404).json({ success: false, message: 'Mail not found.' });
    }

    const currentUserId = (req.user?._id || req.user?.id)?.toString();
    const currentUserEmail = req.user?.email ? req.user.email.toLowerCase() : '';
    const recipientUserId = mail.recipient?.user?.toString();
    const recipientEmail = mail.recipient?.email ? mail.recipient.email.toLowerCase() : '';

    const isOwner =
      (recipientUserId && currentUserId && recipientUserId === currentUserId) ||
      (recipientEmail && currentUserEmail && recipientEmail === currentUserEmail);

    if (!isOwner) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: You can only modify your own mails.',
      });
    }

    mail.read = true;
    mail.readAt = new Date();
    await mail.save();

    const filter = getUserMailFilter(req);
    const unreadCount = await countUnreadMails(filter);

    return res.status(200).json({
      success: true,
      message: 'Mail marked as read',
      mail,
      unreadCount,
      data: { mail, unreadCount },
    });
  } catch (error) {
    return next(error);
  }
}

/**
 * PATCH /api/mails/mark-all-read
 * Mark all unread mails belonging to the authenticated user as read.
 */
export async function markAllMailsRead(req, res, next) {
  try {
    const filter = getUserMailFilter(req);
    const result = await Mail.updateMany(
      { ...filter, read: false },
      { $set: { read: true, readAt: new Date() } }
    );

    return res.status(200).json({
      success: true,
      message: 'All mails marked as read',
      modifiedCount: result.modifiedCount,
      unreadCount: 0,
      data: {
        modifiedCount: result.modifiedCount,
        unreadCount: 0,
      },
    });
  } catch (error) {
    return next(error);
  }
}
