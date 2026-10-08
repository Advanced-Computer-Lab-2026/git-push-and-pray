import { verifyToken } from '../services/authService.js';
import { errorResponse } from '../utils/apiResponse.js';

export function requireAuth(req, res, next) {
  const authorization = req.headers.authorization || '';
  const token = authorization.startsWith('Bearer ') ? authorization.slice(7) : null;

  if (!token) {
    return errorResponse(res, 'Authentication required.', 401);
  }

  const payload = verifyToken(token);
  if (!payload) {
    return errorResponse(res, 'Invalid or expired token.', 401);
  }

  req.user = payload;
  return next();
}
