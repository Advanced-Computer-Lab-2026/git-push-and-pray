import test from 'node:test';
import assert from 'node:assert/strict';
import { mailService } from '../src/services/mailService.js';
import { forgotPassword } from '../src/controllers/authController.js';
import OtpToken from '../src/models/OtpToken.js';
import User from '../src/models/User.js';
import { generateToken, verifyToken } from '../src/utils/token.js';

test('Password Reset - OTP Generation produces valid 6-digit numeric strings', () => {
  for (let i = 0; i < 20; i++) {
    const otp = mailService.generateOtp();
    assert.equal(typeof otp, 'string');
    assert.equal(otp.length, 6);
    assert.match(otp, /^\d{6}$/);
  }
});

test('Password Reset - Reset Token signs and verifies with purpose', () => {
  const token = generateToken({ email: 'test@student.guc.edu.eg', purpose: 'password_reset' });
  const decoded = verifyToken(token);
  assert.equal(decoded.email, 'test@student.guc.edu.eg');
  assert.equal(decoded.purpose, 'password_reset');
});

test('Req 2: reset code is sent through SMTP to the supplied GUC email', async () => {
  let delivered;
  const result = await mailService.sendOtpEmail('test@student.guc.edu.eg', '102938', {
    createTransport: () => ({
      sendMail: async (message) => { delivered = message; },
    }),
  });

  assert.equal(result, 'email');
  assert.equal(delivered.to, 'test@student.guc.edu.eg');
  assert.match(delivered.subject, /password reset/i);
  assert.match(delivered.text, /102938/);
  assert.match(delivered.text, /10 minutes/);
});

test('Req 2: failed delivery removes the new code and reports a retryable error', async (t) => {
  t.mock.method(User, 'findOne', async () => ({ accountStatus: 'active' }));
  t.mock.method(OtpToken, 'deleteMany', async () => {});
  t.mock.method(OtpToken, 'create', async () => ({ _id: 'new-code-id' }));
  const removeCode = t.mock.method(OtpToken, 'deleteOne', async () => {});
  t.mock.method(mailService, 'sendOtpEmail', async () => { throw new Error('Unavailable transport'); });

  const response = {
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
  await forgotPassword({ body: { email: 'test@student.guc.edu.eg' } }, response, assert.ifError);

  assert.deepEqual(removeCode.mock.calls[0].arguments, [{ _id: 'new-code-id' }]);
  assert.equal(response.statusCode, 503);
  assert.equal(response.body.success, false);
  assert.doesNotMatch(response.body.message, /Unavailable transport/);
});
