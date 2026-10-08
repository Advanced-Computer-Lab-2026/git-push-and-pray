import { authService } from '../services/authService.js';
import { AppError } from '../utils/AppError.js';

export function requireAuth(req, res, next) {
  const token = req.cookies?.token;

  if (!token) {
    return next(new AppError('Authentication required', 401));
  }

  const decoded = authService.verifyToken(token);
  if (!decoded) {
    return next(new AppError('Invalid or expired token', 401));
  }

  req.user = decoded;
  return next();
}
