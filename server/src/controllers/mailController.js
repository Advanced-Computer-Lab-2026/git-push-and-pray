import mongoose from 'mongoose';
import Mail from '../models/Mail.js';
import User from '../models/User.js';
import StudentProfile from '../models/StudentProfile.js';
import AcademicTerm from '../models/AcademicTerm.js';
import { sendMail } from '../services/mailService.js';
import { processCompletedTermProbationWarnings } from '../services/probationWarningService.js';
import { escapeRegex } from '../utils/validation.js';
import { ROLES } from '../constants/roles.js';

/**
 * Mail Controller (Requirements 13 & 118 + User-to-User Institutional Email)
 *
 * Enforces strict user isolation: each authenticated user can view
 * their own received inbox mails and their own sent mails, and can
 * compose/reply to any user in the GUC database.
 */

// Build isolation filter for received mails of current user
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

// Build isolation filter for mails sent by current user
const getUserSentMailFilter = (req) => {
  const userId = req.user?._id || req.user?.id;
  const userEmail = req.user?.email ? String(req.user.email).trim().toLowerCase() : null;

  const conditions = [];
  if (userId) {
    conditions.push({ 'senderUser.user': userId, type: 'direct_message' });
  }
  if (userEmail) {
    conditions.push({ 'senderUser.email': userEmail, type: 'direct_message' });
  }

  return conditions.length === 1 ? conditions[0] : { $or: conditions };
};

const countUnreadMails = (filter) => Mail.countDocuments({ ...filter, read: false });

/**
 * GET /api/mails
 * List all inbox mails for current user (newest first), sent mails, plus unread count.
 */
export async function getMails(req, res, next) {
  try {
    const inboxFilter = getUserMailFilter(req);
    const sentFilter = getUserSentMailFilter(req);
    const [mails, sentMails, unreadCount] = await Promise.all([
      Mail.find(inboxFilter).sort({ sentAt: -1, createdAt: -1 }).lean(),
      Mail.find(sentFilter).sort({ sentAt: -1, createdAt: -1 }).lean(),
      countUnreadMails(inboxFilter),
    ]);

    return res.status(200).json({
      success: true,
      message: 'Mails retrieved successfully',
      unreadCount,
      mails,
      sentMails,
      data: {
        mails,
        sentMails,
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
 * GET /api/mails/recipients
 * Directory of database users that any authenticated user can search and email.
 */
export async function listMailRecipients(req, res, next) {
  try {
    const q = String(req.query?.q || '').trim();
    const roleFilter = String(req.query?.role || '').trim();

    const userFilter = {};
    if (roleFilter && roleFilter !== 'all') {
      userFilter.role = roleFilter;
    }

    if (q) {
      const regex = new RegExp(escapeRegex(q), 'i');
      const matchingProfiles = await StudentProfile.find({ studentId: regex }).select('user').lean();
      const profileUserIds = matchingProfiles.map((p) => p.user).filter(Boolean);

      userFilter.$or = [
        { fullName: regex },
        { email: regex },
        { role: regex },
        ...(profileUserIds.length ? [{ _id: { $in: profileUserIds } }] : []),
      ];
    }

    const users = await User.find(userFilter)
      .select('_id fullName email role accountStatus advisingStatus')
      .sort({ fullName: 1 })
      .limit(200)
      .lean();

    const userIds = users.map((u) => u._id);
    const profiles = await StudentProfile.find({ user: { $in: userIds } })
      .select('user studentId major currentSemester academicStanding advisor')
      .lean();
    const profileByUser = new Map(profiles.map((p) => [String(p.user), p]));

    const recipients = users.map((u) => {
      const profile = profileByUser.get(String(u._id));
      return {
        id: String(u._id),
        _id: String(u._id),
        fullName: u.fullName || u.email,
        email: u.email,
        role: u.role,
        accountStatus: u.accountStatus || 'active',
        advisingStatus: u.advisingStatus || null,
        studentId: profile?.studentId || null,
        major: profile?.major || null,
      };
    });

    return res.status(200).json({
      success: true,
      recipients,
      data: { recipients },
    });
  } catch (error) {
    return next(error);
  }
}

/**
 * POST /api/mails
 * Compose and send an email to one or more users in our database.
 */
export async function composeMail(req, res, next) {
  try {
    const senderId = req.user?._id || req.user?.id;
    const senderEmail = req.user?.email ? String(req.user.email).trim().toLowerCase() : '';
    const senderName = req.user?.fullName || req.user?.name || senderEmail || 'GUC User';
    const senderRole = req.user?.role || '';

    const rawTo = req.body?.to ?? req.body?.recipientEmail ?? req.body?.recipients ?? req.body?.recipientId;
    const subject = typeof req.body?.subject === 'string' ? req.body.subject.trim() : '';
    const body = typeof req.body?.body === 'string' ? req.body.body.trim() : '';
    const parentMailId = req.body?.parentMailId && mongoose.isValidObjectId(req.body.parentMailId)
      ? req.body.parentMailId
      : null;

    if (!rawTo || (Array.isArray(rawTo) && rawTo.length === 0)) {
      return res.status(400).json({
        success: false,
        message: 'At least one recipient GUC email or user is required.',
      });
    }
    if (!subject) {
      return res.status(400).json({
        success: false,
        message: 'Subject is required.',
      });
    }
    if (subject.length > 200) {
      return res.status(400).json({
        success: false,
        message: 'Subject must be at most 200 characters.',
      });
    }
    if (!body) {
      return res.status(400).json({
        success: false,
        message: 'Message body is required.',
      });
    }
    if (body.length > 10000) {
      return res.status(400).json({
        success: false,
        message: 'Message body must be at most 10,000 characters.',
      });
    }

    const rawTokens = Array.isArray(rawTo)
      ? rawTo.flatMap((entry) => String(entry || '').split(/[,;]+/))
      : String(rawTo).split(/[,;]+/);
    const targets = [...new Set(rawTokens.map((t) => t.trim()).filter(Boolean))];

    if (targets.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'At least one valid recipient email is required.',
      });
    }

    const resolvedUsers = [];
    for (const target of targets) {
      let recipientUser = null;
      if (mongoose.isValidObjectId(target)) {
        recipientUser = await User.findById(target).select('_id fullName email role').lean();
      }
      if (!recipientUser) {
        const normalized = target.toLowerCase();
        recipientUser = await User.findOne({
          $or: [
            { email: normalized },
            { email: { $regex: new RegExp(`^\\s*${escapeRegex(normalized)}\\s*$`, 'i') } },
          ],
        })
          .select('_id fullName email role')
          .lean();
      }
      if (!recipientUser) {
        return res.status(404).json({
          success: false,
          message: `No user found in the database for "${target}". Please select a registered GUC user.`,
        });
      }
      resolvedUsers.push(recipientUser);
    }

    const sentAt = new Date();
    const createdMails = [];
    for (const recipientUser of resolvedUsers) {
      const mail = await sendMail({
        recipient: {
          user: recipientUser._id,
          email: recipientUser.email,
          fullName: recipientUser.fullName || '',
          role: recipientUser.role || '',
        },
        sender: senderName,
        senderUser: {
          user: senderId,
          fullName: senderName,
          email: senderEmail,
          role: senderRole,
        },
        subject,
        body,
        type: 'direct_message',
        parentMail: parentMailId,
        triggeredBy: {
          user: senderId,
          fullName: senderName,
        },
        sentAt,
      });
      createdMails.push(mail);
    }

    return res.status(201).json({
      success: true,
      message:
        createdMails.length === 1
          ? `Email sent to ${resolvedUsers[0].fullName || resolvedUsers[0].email}.`
          : `Email sent to ${createdMails.length} recipients.`,
      mail: createdMails[0],
      mails: createdMails,
      data: {
        mail: createdMails[0],
        mails: createdMails,
      },
    });
  } catch (error) {
    return next(error);
  }
}

/**
 * POST /api/mails/probation-warnings/evaluate
 * Evaluates completed academic terms for Req 118 probation warnings and dispatches
 * warning emails into the affected advising students' inboxes.
 */
export async function triggerProbationWarnings(req, res, next) {
  try {
    if (![ROLES.COORDINATOR, ROLES.ADMINISTRATOR].includes(req.user?.role)) {
      return res.status(403).json({
        success: false,
        message: 'Only Coordinators and Administrators can trigger probation warning evaluations.',
      });
    }

    const requestedTermId = req.body?.termId || req.params?.termId;
    let termsToProcess = [];

    if (requestedTermId) {
      termsToProcess = [{ _id: requestedTermId }];
    } else {
      const completedTerms = await AcademicTerm.find({ status: 'Completed' })
        .sort({ 'dates.termEnd': 1, 'dates.termStart': 1, createdAt: 1 })
        .select('_id academicYear season')
        .lean();
      termsToProcess = completedTerms;
    }

    let totalEvaluated = 0;
    let totalWarningsSent = 0;
    const details = [];

    for (const term of termsToProcess) {
      const result = await processCompletedTermProbationWarnings(String(term._id));
      totalEvaluated += result.evaluated || 0;
      const sentCount = (result.warnings || []).filter((w) => w.sent).length;
      totalWarningsSent += sentCount;
      details.push({
        termId: String(term._id),
        evaluated: result.evaluated,
        skipped: result.skipped,
        warnings: result.warnings,
      });
    }

    return res.status(200).json({
      success: true,
      message:
        termsToProcess.length === 0
          ? 'No completed academic terms found to evaluate.'
          : `Evaluated ${termsToProcess.length} completed term(s). Probation warning emails verified/dispatched: ${totalWarningsSent}.`,
      data: {
        termsProcessed: termsToProcess.length,
        totalEvaluated,
        totalWarningsSent,
        details,
      },
    });
  } catch (error) {
    return next(error);
  }
}

/**
 * GET /api/mails/:id
 * Retrieve a single mail document, verifying ownership (recipient or sender).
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
    const senderUserId = mail.senderUser?.user?.toString();
    const senderEmail = mail.senderUser?.email ? mail.senderUser.email.toLowerCase() : '';

    const isRecipient =
      (recipientUserId && currentUserId && recipientUserId === currentUserId) ||
      (recipientEmail && currentUserEmail && recipientEmail === currentUserEmail);

    const isSender =
      mail.type === 'direct_message' &&
      ((senderUserId && currentUserId && senderUserId === currentUserId) ||
        (senderEmail && currentUserEmail && senderEmail === currentUserEmail));

    if (!isRecipient && !isSender) {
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
