import test from 'node:test';
import assert from 'node:assert/strict';
import { mailService } from '../src/services/mailService.js';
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
