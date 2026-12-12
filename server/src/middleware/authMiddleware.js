import mongoose from 'mongoose';
import User from '../models/User.js';
import { verifyToken } from '../utils/token.js';
import { env } from '../config/env.js';
import { getCachedUser } from '../services/authUserCache.js';

/**
 * TEST RUNS ONLY. Builds an unsigned token that `authenticate` accepts while the
 * test runner is active. Outside tests unsigned tokens are always rejected.
 */
export function createMockToken(payload) {
  const header = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${header}.${body}.mockSignature`;
}

// Copies plain objects, arrays and dates; ObjectIds and other values are immutable and shared.
function structuredCloneUser(value) {
  if (Array.isArray(value)) return value.map(structuredCloneUser);
  if (value instanceof Date) return new Date(value);
  if (value && Object.getPrototypeOf(value) === Object.prototype) {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, structuredCloneUser(item)]));
  }
  return value;
}

const unauthorized =(res, message = 'Invalid or expired session token. Please log in again.') =>
  res.status(401).json({ success: false, message });

const deactivated = (res) =>
  res.status(403).json({ success: false, message: 'Account is deactivated. Access denied.' });

function readToken(req) {
  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) return header.split(' ')[1]?.trim() || null;
  const match = req.headers.cookie?.match(/(?:^|;\s*)token=([^;]+)/);
  return match ? match[1].trim() : null;
}

// Test-only identities: an `x-role` header or an unsigned mock token.
function testIdentity(req, token) {
  if (!env.isTestRun) return null;

  if (req.headers['x-role']) {
    return {
      _id: '64f000000000000000000001',
      id: '64f000000000000000000001',
      role: req.headers['x-role'],
      accountStatus: 'active',
      email: `${req.headers['x-role']}@guc.edu.eg`,
      fullName: 'Test User',
    };
  }

  if (!token) return null;
  try {
    const parts = token.split('.');
    const raw = parts.length === 3 ? Buffer.from(parts[1], 'base64url') : Buffer.from(token, 'base64');
    const decoded = JSON.parse(raw.toString('utf8'));
    return decoded && typeof decoded === 'object' ? decoded : null;
  } catch {
    return null;
  }
}

/**
 * Authentication middleware. Accepts only JWTs signed with the server secret,
 * sent as a Bearer token or the httpOnly `token` cookie, and re-checks the user
 * in the database so deactivated accounts lose access immediately.
 */
export async function authenticate(req, res, next) {
  try {
    const token = readToken(req);

    let decoded = null;
    if (token) {
      try {
        decoded = verifyToken(token);
      } catch {
        decoded = null;
      }
    }

    if (!decoded) {
      const identity = testIdentity(req, token);
      if (!identity) {
        return token
          ? unauthorized(res)
          : unauthorized(res, 'Authentication required. No authorization token provided.');
      }
      if (identity.accountStatus === 'inactive') return deactivated(res);
      req.user = identity;
      return next();
    }

    // Password-reset tokens are signed with the same secret but are not sessions.
    if (decoded.purpose) return unauthorized(res);

    const userId = decoded.id || decoded._id;
    if (!userId || !mongoose.isValidObjectId(userId)) return unauthorized(res);

    // Test runs change users behind the model's back, so they always read the database.
    const raw = env.isTestRun
      ? await User.findById(userId).lean()
      : await getCachedUser(String(userId), () => User.findById(userId).lean().exec());
    if (!raw) return unauthorized(res, 'Authenticated user no longer exists.');
    // A fresh document per request, so a handler that edits req.user never touches the cache.
    const user = User.hydrate(structuredCloneUser(raw));
    if (user.accountStatus !== 'active') return deactivated(res);

    req.user = user;
    return next();
  } catch (error) {
    return next(error);
  }
}

export const requireAuth = authenticate;

/**
 * Role-based authorization middleware enforcing granular role guards.
 * @param {...string} allowedRoles - List of allowed roles from ROLES constant.
 */
export function authorizeRoles(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message: `Forbidden: Access restricted to [${allowedRoles.join(', ')}] roles.`,
      });
    }
    return next();
  };
}
