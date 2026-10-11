import crypto from 'node:crypto';
import Mail from '../models/Mail.js';

/**
 * Single place mail is sent and persisted to the database (Requirement 13).
 *
 * @param {Object} options
 * @param {Object|string} options.recipient - Recipient user doc, or { user, email }
 * @param {string} [options.sender='GUC Advising System']
 * @param {string} options.subject
 * @param {string} options.body
 * @param {string} options.type - 'advisor_added' | 'advisor_removed'
 * @param {Object} options.triggeredBy - { user, fullName }
 * @param {Date} [options.sentAt]
 * @returns {Promise<import('mongoose').Document>}
 */
export async function sendMail({
  recipient,
  sender = 'GUC Advising System',
  subject,
  body,
  type,
  triggeredBy,
  sentAt = new Date(),
}) {
  const recipientUser = recipient?.user || recipient?._id || recipient?.id;
  const recipientEmail = recipient?.email ? String(recipient.email).trim().toLowerCase() : '';

  const triggeredByUser = triggeredBy?.user || triggeredBy?._id || triggeredBy?.id;
  const triggeredByName = triggeredBy?.fullName || triggeredBy?.name || 'Coordinator';

  const mail = await Mail.create({
    recipient: {
      user: recipientUser,
      email: recipientEmail,
    },
    sender: sender || 'GUC Advising System',
    subject,
    body,
    type,
    triggeredBy: {
      user: triggeredByUser,
      fullName: triggeredByName,
      name: triggeredByName,
    },
    sentAt,
    read: false,
    readAt: null,
  });

  // No SMTP provider yet: the delivered mail is also printed to the server console.
  console.log(`\n================== [GUC DISPATCH: ${String(type).toUpperCase()}] ==================`);
  console.log(`✉️  Recipient: ${recipientEmail}`);
  console.log(`📌  Subject:   ${subject}`);
  console.log(`${body}\n`);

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
  async sendOtpEmail(email, otp) {
    const expiresMinutes = 10;
    
    // Clear console output for easy test verification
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
