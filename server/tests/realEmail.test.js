import test from 'node:test';
import assert from 'node:assert/strict';
import nodemailer from 'nodemailer';
import OtpToken from '../src/models/OtpToken.js';
import User from '../src/models/User.js';
import { forgotPassword } from '../src/controllers/authController.js';
import { sendRealEmail } from '../src/services/mailService.js';

const MAIL_ENV_KEYS = [
  'SMTP_HOST',
  'SMTP_PORT',
  'SMTP_USER',
  'SMTP_PASS',
  'MAIL_FROM_NAME',
  'OTP_REAL_EMAIL_ALLOWLIST',
  'ADVISOR_MAIL_REAL_ALLOWLIST',
];

function configureMailEnv(t, values) {
  const original = Object.fromEntries(MAIL_ENV_KEYS.map((key) => [key, process.env[key]]));
  t.after(() => {
    for (const [key, value] of Object.entries(original)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  for (const key of MAIL_ENV_KEYS) delete process.env[key];
  Object.assign(process.env, values);
}

const configuredEnv = {
  SMTP_HOST: 'smtp.test.invalid',
  SMTP_PORT: '465',
  SMTP_USER: 'sender@example.test',
  SMTP_PASS: 'mock-secret',
  MAIL_FROM_NAME: 'GUC Advising System',
  OTP_REAL_EMAIL_ALLOWLIST: 'adham.abdelkareem@student.guc.edu.eg,hadwa.hassan@guc.edu.eg',
  ADVISOR_MAIL_REAL_ALLOWLIST: 'hadwa.hassan@guc.edu.eg',
};

function mockForgotPasswordModels(t, persistedTokens) {
  t.mock.method(User, 'findOne', async ({ email }) => ({ email, accountStatus: 'active' }));
  t.mock.method(OtpToken, 'deleteMany', async () => ({ deletedCount: 0 }));
  t.mock.method(OtpToken, 'create', async (token) => {
    persistedTokens.push(token);
  });
}

async function requestForgotPassword(email) {
  let statusCode;
  let body;
  const response = {
    status(code) {
      statusCode = code;
      return this;
    },
    json(value) {
      body = value;
      return this;
    },
  };
  await forgotPassword({ body: { email } }, response, (error) => {
    throw error;
  });
  return { statusCode, body };
}

test('Req 2 sends real-path OTP messages to both allowlisted addresses without logging OTP values', async (t) => {
  configureMailEnv(t, configuredEnv);
  const messages = [];
  const persistedTokens = [];
  const stdout = [];
  mockForgotPasswordModels(t, persistedTokens);
  t.mock.method(nodemailer, 'createTransport', (options) => {
    assert.equal(options.host, configuredEnv.SMTP_HOST);
    assert.equal(options.port, 465);
    assert.equal(options.secure, true);
    assert.equal(options.auth.user, configuredEnv.SMTP_USER);
    assert.equal(options.auth.pass, configuredEnv.SMTP_PASS);
    return {
      async sendMail(message) {
        messages.push(message);
      },
      close() {},
    };
  });
  t.mock.method(console, 'log', (...args) => stdout.push(args.join(' ')));

  const results = await Promise.all([
    requestForgotPassword('adham.abdelkareem@student.guc.edu.eg'),
    requestForgotPassword('hadwa.hassan@guc.edu.eg'),
  ]);

  assert.deepEqual(results.map(({ statusCode }) => statusCode), [200, 200]);
  assert.equal(persistedTokens.length, 2);
  assert.equal(messages.length, 2);
  const recipients = [
    'adham.abdelkareem@student.guc.edu.eg',
    'hadwa.hassan@guc.edu.eg',
  ];
  assert.deepEqual(messages.map(({ to }) => to).sort(), [...recipients].sort());
  for (const message of messages) {
    assert.match(message.subject, /password reset/i);
    assert.match(message.text, /expires in 10 minutes/i);
    assert.match(message.text, /If you didn't request this password reset, please ignore this email/i);
  }
  for (const [index, { body: response }] of results.entries()) {
    const message = messages.find(({ to }) => to === recipients[index]);
    const otp = message.text.match(/\b\d{6}\b/)?.[0];
    assert.ok(otp);
    assert.equal(response.success, true);
    assert.doesNotMatch(JSON.stringify(response), new RegExp(otp));
    assert.ok(persistedTokens.some(({ email }) => email === message.to));
  }
  assert.equal(stdout.length, 0);
});

test('Req 13 allowlist is isolated from OTP allowlist and excludes Adham', async (t) => {
  configureMailEnv(t, configuredEnv);
  process.env.SMTP_PORT = '587';
  const messages = [];
  mockForgotPasswordModels(t, []);
  t.mock.method(nodemailer, 'createTransport', (options) => {
    assert.equal(options.secure, false);
    assert.equal(options.requireTLS, true);
    return {
      async sendMail(message) {
        messages.push(message);
      },
      close() {},
    };
  });
  t.mock.method(console, 'log', () => {});

  assert.equal(await sendRealEmail({
    feature: 'advisor',
    recipient: 'hadwa.hassan@guc.edu.eg',
    subject: 'Advisor message',
    body: 'Added to advising',
  }), true);
  assert.equal(await sendRealEmail({
    feature: 'advisor',
    recipient: 'adham.abdelkareem@student.guc.edu.eg',
    subject: 'Not allowed',
    body: 'Must not send',
  }), false);
  assert.equal(await sendRealEmail({
    feature: 'otp',
    recipient: 'unlisted@guc.edu.eg',
    subject: 'Not allowed',
    body: 'Must not send',
  }), false);
  const unlistedOtpResponse = await requestForgotPassword('unlisted@student.guc.edu.eg');
  assert.equal(unlistedOtpResponse.statusCode, 200);
  assert.equal(unlistedOtpResponse.body.success, true);
  assert.equal(messages.length, 1);
  assert.equal(messages[0].to, 'hadwa.hassan@guc.edu.eg');
});

test('missing SMTP configuration falls back without attempting an SMTP send', async (t) => {
  configureMailEnv(t, configuredEnv);
  delete process.env.SMTP_PASS;
  const stdout = [];
  mockForgotPasswordModels(t, []);
  t.mock.method(nodemailer, 'createTransport', () => {
    assert.fail('SMTP transport must not be created without complete credentials');
  });
  t.mock.method(console, 'log', (...args) => stdout.push(args.join(' ')));

  assert.equal(await sendRealEmail({
    feature: 'otp',
    recipient: 'adham.abdelkareem@student.guc.edu.eg',
    subject: 'Not sent',
    body: 'Not sent',
  }), false);
  const result = await requestForgotPassword('adham.abdelkareem@student.guc.edu.eg');
  assert.equal(result.statusCode, 200);
  assert.equal(result.body.success, true);
  assert.match(stdout.join('\n'), /OTP Code:/);
});

test('OTP SMTP failure is contained and never logs the OTP or SMTP error details', async (t) => {
  configureMailEnv(t, configuredEnv);
  const output = [];
  mockForgotPasswordModels(t, []);
  t.mock.method(nodemailer, 'createTransport', () => ({
    async sendMail() {
      throw new Error('mock failure reveals private smtp details');
    },
    close() {},
  }));
  t.mock.method(console, 'log', (...args) => output.push(args.join(' ')));
  t.mock.method(console, 'error', (...args) => output.push(args.join(' ')));

  const result = await requestForgotPassword('adham.abdelkareem@student.guc.edu.eg');
  assert.equal(result.statusCode, 200);
  assert.equal(result.body.success, true);
  assert.doesNotMatch(JSON.stringify(result.body), /\b\d{6}\b/);
  assert.doesNotMatch(output.join('\n'), /private smtp details|mock-secret/);
  assert.match(output.join('\n'), /OTP SMTP delivery failed/);
});
