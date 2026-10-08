import { AppError } from '../utils/AppError.js';

export const allowRoles = (...roles) => (req, res, next) => {
  if (!req.user || !req.user.role) {
    return next(new AppError('User role not found', 403));
  }

  if (!roles.map(r => r.toLowerCase()).includes(req.user.role?.toLowerCase())) {
    return next(new AppError('Access denied: insufficient permissions', 403));
  }

  return next();
};
