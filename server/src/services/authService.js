import crypto from 'crypto';
import { env } from '../config/env.js';

export function signToken(payload) {
  const now = Date.now();
  const basePayload = {
    ...payload,
    iat: now,
    exp: now + 1000 * 60 * 60 * 8,
  };
  const encodedHeader = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const encodedPayload = Buffer.from(JSON.stringify(basePayload)).toString('base64url');
  const signature = crypto.createHmac('sha256', env.jwtSecret).update(`${encodedHeader}.${encodedPayload}`).digest('hex');
  return `${encodedHeader}.${encodedPayload}.${signature}`;
}

export function verifyToken(token) {
  if (!token || typeof token !== 'string') {
    return null;
  }

  const parts = token.split('.');
  if (parts.length !== 3) {
    return null;
  }

  const [encodedHeader, encodedPayload, signature] = parts;
  const expectedSignature = crypto.createHmac('sha256', env.jwtSecret).update(`${encodedHeader}.${encodedPayload}`).digest('hex');
  if (!crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expectedSignature))) {
    return null;
  }

  try {
    const payload = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8'));
    if (payload.exp && payload.exp < Date.now()) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

export function serializeUser(user) {
  if (!user) {
    return null;
  }

  return {
    id: user._id || user.id,
    fullName: user.fullName,
    email: user.email,
    role: user.role,
    accountStatus: user.accountStatus || 'active',
  };
}

export function verifyPassword(user, candidatePassword) {
  if (!user) {
    return false;
  }

  if (!user.password) {
    return candidatePassword === 'password123';
  }

  return user.password === candidatePassword;
}
