import crypto from 'node:crypto';
import mongoose from 'mongoose';
import nodemailer from 'nodemailer';
import Mail from '../models/Mail.js';
import User from '../models/User.js';
import { env } from '../config/env.js';

let smtpTransport;

function createSmtpTransport() {
  const { host, port, secure, user, password, from } = env.smtp;
  if (!host || !Number.isInteger(port) || port < 1 || port > 65535 || (!from && !user)) {
    throw new Error('SMTP is not configured. Set SMTP_HOST, SMTP_PORT, and SMTP_FROM (or SMTP_USER).');
  }
  if (Boolean(user) !== Boolean(password)) {
    throw new Error('SMTP authentication requires both SMTP_USER and SMTP_PASSWORD.');
  }

  if (!smtpTransport) {
    smtpTransport = nodemailer.createTransport({
      host,
      port,
      secure,
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 15000,
      ...(user ? { auth: { user, pass: password } } : {}),
    });
  }
  return smtpTransport;
}

/**
 * Single place mail is sent and persisted to the database (Requirements 2, 13 & 118 + User-to-User Mail).
 *
 * @param {Object} options
 * @param {Object|string} options.recipient - Recipient user doc, or { user, email, fullName?, role? }
 * @param {string} [options.sender='GUC Advising System']
 * @param {Object} [options.senderUser] - Optional sender user metadata { user, fullName, email, role }
 * @param {string} options.subject
 * @param {string} options.body
 * @param {string} [options.type='direct_message'] - 'advisor_added' | 'advisor_removed' | 'probation_warning' | 'direct_message' | 'password_reset_otp' | 'system'
 * @param {Object} [options.triggeredBy] - { user?, fullName }
 * @param {Object|string} [options.parentMail] - Optional parent Mail ObjectId when replying
 * @param {Date} [options.sentAt]
 * @param {string} [options.idempotencyKey] - Prevents duplicate system-generated mail records.
 * @param {boolean} [options.deliverExternally] - Send through the configured SMTP provider.
 * @returns {Promise<import('mongoose').Document>}
 */
export async function sendMail(
  {
    recipient,
    sender = 'GUC Advising System',
    senderUser = null,
    subject,
    body,
    type = 'direct_message',
    triggeredBy,
    parentMail = null,
    sentAt = new Date(),
    idempotencyKey,
    deliverExternally = false,
  },
  { createTransport = createSmtpTransport } = {},
) {
  const recipientUser = recipient?.user || recipient?._id || recipient?.id;
  const recipientEmail = recipient?.email ? String(recipient.email).trim().toLowerCase() : '';
  const recipientFullName = recipient?.fullName ? String(recipient.fullName).trim() : '';
  const recipientRole = recipient?.role ? String(recipient.role).trim() : '';

  const triggeredByUser =
    triggeredBy?.user || triggeredBy?._id || triggeredBy?.id || senderUser?.user || senderUser?._id || null;
  const triggeredByName =
    triggeredBy?.fullName || triggeredBy?.name || senderUser?.fullName || sender || 'Coordinator';

  const normalizedSenderUser = senderUser
    ? {
        user: senderUser.user || senderUser._id || senderUser.id || null,
        fullName: senderUser.fullName ? String(senderUser.fullName).trim() : '',
        email: senderUser.email ? String(senderUser.email).trim().toLowerCase() : '',
        role: senderUser.role ? String(senderUser.role).trim() : '',
      }
    : {
        user: triggeredByUser || null,
        fullName: triggeredByName || '',
        email: '',
        role: '',
      };

  let mail;
  if (idempotencyKey) {
    mail = await Mail.findOne({ idempotencyKey });
  }
  if (!mail) {
    try {
      mail = await Mail.create({
        recipient: {
          user: recipientUser,
          email: recipientEmail,
          fullName: recipientFullName,
          role: recipientRole,
        },
        sender: sender || normalizedSenderUser.fullName || 'GUC Advising System',
        senderUser: normalizedSenderUser,
        subject,
        body,
        type,
        parentMail: parentMail || null,
        idempotencyKey,
        triggeredBy: {
          user: triggeredByUser,
          fullName: triggeredByName,
          name: triggeredByName,
        },
        sentAt,
        emailDeliveredAt: null,
        read: false,
        readAt: null,
      });
    } catch (error) {
      if (!idempotencyKey || error?.code !== 11000) throw error;
      mail = await Mail.findOne({ idempotencyKey });
      if (!mail) throw error;
    }
  }

  if (deliverExternally && !mail.emailDeliveredAt) {
    const hasCustomTransport = createTransport !== createSmtpTransport;
    const hasConfiguredSmtp = Boolean(
      env.smtp?.host &&
        Number.isInteger(env.smtp?.port) &&
        env.smtp.port >= 1 &&
        env.smtp.port <= 65535 &&
        (env.smtp?.from || env.smtp?.user),
    );
    if (hasCustomTransport || hasConfiguredSmtp) {
      const transport = createTransport();
      await transport.sendMail({
        from: env.smtp.from || env.smtp.user || sender,
        to: recipientEmail,
        subject,
        text: body,
      });
      mail.emailDeliveredAt = new Date();
      await mail.save();
    } else {
      console.log(`\n================== [GUC DISPATCH: ${String(type || 'MAIL').toUpperCase()}] ==================`);
      console.log(`To:      ${recipientEmail}`);
      console.log(`Subject: ${subject}`);
      console.log('========================================================================\n');
      mail.emailDeliveredAt = new Date();
      await mail.save();
    }
  }

  console.log(`[mail] ${deliverExternally ? 'Sent' : 'Stored'} ${String(type)} message for ${recipientEmail}.`);

  return mail;
}

/**
 * Mail & OTP Dispatcher Service (Requirements 2, 13 & 118)
 */
export const mailService = {
  /**
   * Generates a 6-digit numeric one-time password.
   * @returns {string} 6-digit OTP string.
   */
  generateOtp() {
    return crypto.randomInt(100000, 1000000).toString();
  },

  /**
   * Dispatches the Requirement 2 OTP to the recipient's institutional email address
   * and stores it in their in-app Mail inbox.
   *
   * @param {string} email - Destination GUC email address.
   * @param {string} otp - The 6-digit one-time password.
   * @param {Object} [user] - Optional user document to persist the OTP in their in-app mailbox.
   * @returns {Promise<boolean>}
   */
  async sendOtpEmail(email, otp, user = null) {
    const expiresMinutes = 10;
    const normalizedEmail = String(email || '').trim().toLowerCase();

    console.log('\n================== [GUC DISPATCH: PASSWORD RESET OTP] ==================');
    console.log(`✉️  Recipient: ${normalizedEmail}`);
    console.log(`🔑  OTP Code:  ${otp}`);
    console.log(`⏳  Validity:  ${expiresMinutes} minutes`);
    console.log('ℹ️  Action:    Use this code in the password reset verification dialog.');
    console.log('========================================================================\n');

    let targetUser = user;
    if (!targetUser && mongoose.connection.readyState === 1 && normalizedEmail) {
      try {
        targetUser = await User.findOne({ email: normalizedEmail })
          .select('_id fullName email role')
          .lean();
      } catch {
        targetUser = null;
      }
    }

    if (targetUser && (targetUser._id || targetUser.id)) {
      try {
        await sendMail({
          recipient: {
            user: targetUser._id || targetUser.id,
            email: targetUser.email || normalizedEmail,
            fullName: targetUser.fullName || '',
            role: targetUser.role || '',
          },
          sender: 'GUC Identity & Access',
          subject: 'Your GUC Password Reset Verification Code (OTP)',
          body: `Dear ${targetUser.fullName || 'GUC User'},\n\nYour 6-digit one-time password (OTP) for resetting your GUC Advising System password is:\n\n${otp}\n\nThis code is valid for ${expiresMinutes} minutes.\nIf you did not request a password reset, please ignore this message.\n\nGUC Identity & Access Management`,
          type: 'password_reset_otp',
          triggeredBy: { fullName: 'GUC Identity & Access' },
          deliverExternally: true,
        });
      } catch (err) {
        console.error('[Req 2] Failed to persist or deliver OTP mail:', err.message);
      }
    }

    return true;
  },

  sendMail,
};
