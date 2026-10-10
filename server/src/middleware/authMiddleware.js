import User from '../models/User.js';
import { verifyToken } from '../utils/token.js';
import { ROLES } from '../constants/roles.js';
import { AppError } from '../utils/AppError.js';

/**
 * Authentication middleware that protects private endpoints by validating the session JWT.
 *
 * Accepts the token either via the standard HTTP Authorization header ('Bearer <token>')
 * or via an HTTP-only cookie. It ensures both signature validity and that the account
 * remains actively flagged in the database, satisfying Requirement 1 & Requirement 3.
 */
export async function authenticate(req, res, next) {
  try {
    let token = null;

    // Check Authorization header (standard REST approach)
    if (req.headers.authorization && req.headers.authorization.startsWith('Bearer ')) {
      token = req.headers.authorization.split(' ')[1];
    } else if (req.headers.cookie) {
      // Parse token from cookie header if present
      const match = req.headers.cookie.match(/(?:^|;\s*)token=([^;]+)/);
      if (match) token = match[1];
    }

    if (!token) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required. No authorization token provided.',
      });
    }

    // Verify token cryptographic signature and expiry
    let decoded;
    try {
      decoded = verifyToken(token);
    } catch (err) {
      return res.status(401).json({
        success: false,
        message: 'Invalid or expired session token. Please log in again.',
      });
    }

    // Retrieve active user record to ensure account is still active and valid in DB
    const user = await User.findById(decoded.id);
    if (!user) {
      return res.status(401).json({
        success: false,
        message: 'Authenticated user no longer exists.',
      });
    }

    if (user.accountStatus !== 'active') {
      return res.status(403).json({
        success: false,
        message: 'Account is deactivated. Access denied.',
      });
    }

    // Attach user record and decoded token info to the request pipeline
    req.user = user;
    return next();
  } catch (error) {
    return next(error);
  }
}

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
