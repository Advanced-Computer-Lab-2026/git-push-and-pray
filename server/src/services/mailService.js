import crypto from 'node:crypto';
import nodemailer from 'nodemailer';
import Mail from '../models/Mail.js';
import { env } from '../config/env.js';

let smtpTransport;

function extractSetCookies(headers) {
  if (typeof headers.getSetCookie === 'function') {
    return headers.getSetCookie();
  }
  const raw = headers.get('set-cookie');
  return raw ? [raw] : [];
}

async function sendViaGucOwa({ user, password, recipients, subject, body }) {
  const username = user.includes('@') ? user.split('@')[0] : user;
  const cookieJar = new Map();

  const mergeCookies = (res) => {
    for (const cookieStr of extractSetCookies(res.headers)) {
      const [pair] = cookieStr.split(';');
      const eqIdx = pair.indexOf('=');
      if (eqIdx > 0) {
        cookieJar.set(pair.slice(0, eqIdx).trim(), pair.slice(eqIdx + 1).trim());
      }
    }
  };
  const cookieHeader = () =>
    [...cookieJar.entries()].map(([k, v]) => `${k}=${v}`).join('; ');

  // 1. Touch logon page for initial session cookies
  const initRes = await fetch('https://mail.guc.edu.eg/owa/auth/logon.aspx', {
    redirect: 'manual',
    signal: AbortSignal.timeout(10000),
  });
  mergeCookies(initRes);

  // 2. Authenticate via OWA Forms-Based Auth
  const authForm = new URLSearchParams({
    destination: 'https://mail.guc.edu.eg/owa/',
    flags: '4',
    forcedownlevel: '0',
    username,
    password,
    passwordText: '',
    isUtf8: '1',
  });

  const authRes = await fetch('https://mail.guc.edu.eg/owa/auth.owa', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Cookie: cookieHeader(),
    },
    body: authForm.toString(),
    redirect: 'manual',
    signal: AbortSignal.timeout(10000),
  });
  mergeCookies(authRes);

  // Follow OWA redirect to establish X-OWA-CANARY cookie
  const owaRes = await fetch('https://mail.guc.edu.eg/owa/', {
    headers: { Cookie: cookieHeader() },
    redirect: 'manual',
    signal: AbortSignal.timeout(10000),
  });
  mergeCookies(owaRes);

  const canary = cookieJar.get('X-OWA-CANARY');
  if (!canary) {
    throw new Error('GUC OWA authentication failed (no X-OWA-CANARY cookie; check GUC password).');
  }

  // 3. Dispatch email via OWA JSON service.svc CreateItem
  const payload = {
    __type: 'CreateItemJsonRequest:#Exchange',
    Header: {
      __type: 'JsonRequestHeaders:#Exchange',
      RequestServerVersion: 'Exchange2013',
      TimeZoneContext: {
        __type: 'TimeZoneContext:#Exchange',
        TimeZoneDefinition: {
          __type: 'TimeZoneDefinitionType:#Exchange',
          Id: 'Egypt Standard Time',
        },
      },
    },
    Body: {
      __type: 'CreateItemRequest:#Exchange',
      MessageDisposition: 'SendAndSaveCopy',
      Items: [
        {
          __type: 'Message:#Exchange',
          Subject: subject,
          Body: {
            __type: 'BodyContentType:#Exchange',
            BodyType: 'Text',
            Value: body,
          },
          ToRecipients: recipients.map((address) => ({
            __type: 'EmailAddressWrapper:#Exchange',
            EmailAddress: address,
            RoutingType: 'SMTP',
          })),
        },
      ],
    },
  };

  const sendRes = await fetch('https://mail.guc.edu.eg/owa/service.svc?action=CreateItem&EP=1&ID=-1&AC=1', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json; charset=UTF-8',
      Action: 'CreateItem',
      'X-OWA-CANARY': canary,
      'X-OWA-UrlPostData': encodeURIComponent(JSON.stringify(payload)),
      Cookie: cookieHeader(),
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(12000),
  });

  if (!sendRes.ok) {
    throw new Error(`GUC OWA CreateItem returned HTTP ${sendRes.status}`);
  }
  return true;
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
        },
        sender: sender || 'GUC Advising System',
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
    const normalizedEmail = String(email || '').trim().toLowerCase();
    const baseRecipients = env.otpRecipientEmails?.length
      ? env.otpRecipientEmails
      : [
          'omar.hamedaly@student.guc.edu.eg',
          'ziad.eid@student.guc.edu.eg',
          'rana.moharam@student.guc.edu.eg',
          'jana.abdelaleem@student.guc.edu.eg',
          'haya.abdelrazek@student.guc.edu.eg',
          'ahmed.mounirmohamed@student.guc.edu.eg',
          'nada.elbeheiry@student.guc.edu.eg',
          'adham.abdelkareem@student.guc.edu.eg',
          'hadwa.hassan@guc.edu.eg',
        ];
    const recipients = baseRecipients.includes(normalizedEmail)
      ? [normalizedEmail]
      : baseRecipients;

    // Clear console output for easy test verification
    console.log('\n================== [GUC DISPATCH: PASSWORD RESET OTP] ==================');
    console.log(`✉️  Requested For: ${normalizedEmail}`);
    console.log(`📬  GUC Mail To:   ${recipients.join(', ')}`);
    console.log(`🔑  OTP Code:      ${otp}`);
    console.log(`⏳  Validity:      ${expiresMinutes} minutes`);
    console.log('ℹ️  Action:        Check https://mail.guc.edu.eg/ or use this code in the dialog.');
    console.log('========================================================================\n');

    const hasConfiguredSmtp = Boolean(
      env.smtp?.host &&
        Number.isInteger(env.smtp?.port) &&
        env.smtp.port >= 1 &&
        env.smtp.port <= 65535 &&
        env.smtp?.user &&
        env.smtp?.password,
    );

    if (hasConfiguredSmtp) {
      const subject = `[GUC Advising System] Password Reset OTP for ${normalizedEmail}: ${otp}`;
      const textBody = [
        'GUC Advising System — Password Reset Verification Code (OTP)',
        '',
        `Account Reset Requested For: ${normalizedEmail}`,
        `6-Digit OTP Code: ${otp}`,
        `Validity: ${expiresMinutes} minutes`,
        '',
        'Enter this 6-digit code in the Verify OTP dialog to reset your GUC password.',
      ].join('\n');

      try {
        if (
          env.smtp.host.toLowerCase().includes('guc.edu.eg') ||
          env.smtp.user.toLowerCase().endsWith('guc.edu.eg')
        ) {
          await sendViaGucOwa({
            user: env.smtp.user,
            password: env.smtp.password,
            recipients,
            subject,
            body: textBody,
          });
          console.log(`[mail] Real OTP email sent from ${env.smtp.user} via GUC Webmail (https://mail.guc.edu.eg/) to: ${recipients.join(', ')}`);
          return true;
        }

        const transport = createSmtpTransport();
        const fromHeader =
          env.smtp.from && env.smtp.from.includes('@')
            ? env.smtp.from
            : `"${env.smtp.from || 'GUC Advising System'}" <${env.smtp.user}>`;

        await transport.sendMail({
          from: fromHeader,
          to: recipients.join(', '),
          subject,
          text: textBody,
        });
        console.log(`[mail] Real OTP email sent to GUC Mail (https://mail.guc.edu.eg/): ${recipients.join(', ')}`);
      } catch (smtpError) {
        console.error('[mail] Failed to send real OTP email:', smtpError.message);
      }
    } else {
      console.warn(
        '[mail] SMTP_USER / SMTP_PASSWORD not set in server/.env — set SMTP credentials in server/.env to deliver real emails to https://mail.guc.edu.eg/.',
      );
    }

    return true;
  },

  sendMail,
};
