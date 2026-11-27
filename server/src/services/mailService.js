import crypto from 'node:crypto';
import nodemailer from 'nodemailer';
import Mail from '../models/Mail.js';
import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';

let smtpTransport;

function isSmtpConfigured() {
  return Boolean(
    env.smtp?.host &&
      Number.isInteger(env.smtp?.port) &&
      env.smtp.port >= 1 &&
      env.smtp.port <= 65535 &&
      (env.smtp?.from || env.smtp?.user),
  );
}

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
 * Single place mail is sent and persisted to the database (Requirement 13).
 *
 * @param {Object} options
 * @param {Object|string} options.recipient - Recipient user doc, or { user, email }
 * @param {string} [options.sender='GUC Advising System']
 * @param {string} options.subject
 * @param {string} options.body
 * @param {string} options.type - 'advisor_added' | 'advisor_removed' | 'probation_warning'
 * @param {Object} options.triggeredBy - { user?, fullName }
 * @param {Date} [options.sentAt]
 * @param {string} [options.idempotencyKey] - Prevents duplicate system-generated mail records.
 * @param {boolean} [options.deliverExternally] - Send through the configured SMTP provider.
 * @returns {Promise<import('mongoose').Document>}
 */
export async function sendMail(
  {
    recipient,
    sender = 'GUC Advising System',
    subject,
    body,
    type,
    triggeredBy,
    sentAt = new Date(),
    idempotencyKey,
    deliverExternally = false,
    senderUser = null,
    parentMail = null,
  },
  { createTransport = createSmtpTransport } = {},
) {
  const recipientUser = recipient?.user || recipient?._id || recipient?.id;
  const recipientEmail = recipient?.email ? String(recipient.email).trim().toLowerCase() : '';

  const triggeredByUser = triggeredBy?.user || triggeredBy?._id || triggeredBy?.id;
  const triggeredByName = triggeredBy?.fullName || triggeredBy?.name || 'Coordinator';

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
          fullName: recipient?.fullName || '',
          role: recipient?.role || '',
        },
        sender: sender || 'GUC Advising System',
        ...(senderUser ? { senderUser } : {}),
        ...(parentMail ? { parentMail } : {}),
        subject,
        body,
        type,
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
    if (hasCustomTransport || isSmtpConfigured()) {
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
      console.log('------------------------------------------------------------------------');
      console.log(String(body ?? ''));
      console.log('========================================================================\n');
      mail.emailDeliveredAt = new Date();
      await mail.save();
    }
  }

  console.log(`[mail] ${deliverExternally ? 'Sent' : 'Stored'} ${String(type)} message for ${recipientEmail}.`);

  return mail;
}

/**
 * Mail & OTP Dispatcher Service
 * 
 * Educational note:
 * Uses Node's native crypto.randomInt to guarantee cryptographically uniform randomness
 * across the 100000–999999 range, avoiding biased pseudo-random PRNGs like Math.random().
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
   * Dispatches the OTP to the recipient's institutional email address.
   * In development and local test environments, formats and logs the email to console
   * to guarantee smooth end-to-end testing without external mail server blockers.
   * 
   * @param {string} email - Destination GUC email address.
   * @param {string} otp - The 6-digit one-time password.
   * @returns {Promise<boolean>}
   */
  async sendOtpEmail(email, otp, { createTransport = createSmtpTransport } = {}) {
    const expiresMinutes = 10;

    if (createTransport !== createSmtpTransport || isSmtpConfigured()) {
      try {
        await createTransport().sendMail({
          from: env.smtp.from || env.smtp.user,
          to: email,
          subject: 'Your password reset code',
          text: [
            `Your one-time password (OTP) is ${otp}.`,
            '',
            `It is valid for ${expiresMinutes} minutes. Enter it in the password reset dialog to choose a new password.`,
            'If you did not ask to reset your password, you can ignore this email.',
            '',
            'GUC Advising System',
          ].join('\n'),
        });
      } catch (error) {
        console.error('[mail] Failed to send the password reset OTP:', error.message);
        throw new AppError('We could not send the code to your GUC email. Please try again later.', 502);
      }
      console.log(`[mail] Sent password reset OTP to ${email}.`);
      return true;
    }

    // No SMTP configured (local development): print the code so the reset can still be tested.
    console.log('\n================== [GUC DISPATCH: PASSWORD RESET OTP] ==================');
    console.log(`✉️  Recipient: ${email}`);
    console.log(`🔑  OTP Code:  ${otp}`);
    console.log(`⏳  Validity:  ${expiresMinutes} minutes`);
    console.log('ℹ️  Action:    Use this code in the password reset verification dialog.');
    console.log('========================================================================\n');

    return true;
  },

  sendMail,
};
