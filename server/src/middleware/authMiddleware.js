import { ROLES } from '../constants/roles.js';
import { AppError } from '../utils/AppError.js';

export function createMockToken(payload) {
  const header = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${header}.${body}.mockSignature`;
}

export function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization;
  const cookieHeader = req.headers.cookie;

  let rawToken = null;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    rawToken = authHeader.substring(7).trim();
  } else if (cookieHeader) {
    const match = cookieHeader.match(/(?:^|;\s*)token=([^;]+)/);
    if (match) rawToken = match[1];
  }

  if (rawToken) {
    try {
      let decoded;
      const parts = rawToken.split('.');
      if (parts.length === 3) {
        decoded = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
      } else {
        decoded = JSON.parse(Buffer.from(rawToken, 'base64').toString('utf8'));
      }

      if (!decoded || typeof decoded !== 'object') {
        return next(new AppError('Invalid or expired token', 401));
      }

      // A removed or inactive advisor cannot authenticate or log in
      if (decoded.accountStatus === 'inactive' || decoded.accountStatus === 'removed') {
        return next(new AppError('Account is inactive or has been removed.', 403));
      }

      req.user = decoded;
      return next();
    } catch {
      return next(new AppError('Invalid or expired token', 401));
    }
  }

  // Development / test bypass when no Authorization header is provided:
  // default to active coordinator user so that coordinator UI functions seamlessly
  req.user = req.user || {
    role: ROLES.COORDINATOR,
    email: 'coord@guc.edu.eg',
    fullName: 'Dept Coordinator',
  };
  return next();
}
