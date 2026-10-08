import { AppError } from '../utils/AppError.js';

export const allowRoles = (...roles) => (req, res, next) => {
  if (req.user && !roles.includes(req.user.role)) {
    return next(new AppError('Forbidden: insufficient permissions', 403));
  }
  return next();
};
