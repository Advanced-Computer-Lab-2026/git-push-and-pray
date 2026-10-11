import { AppError } from '../utils/AppError.js';
import { ROLES } from '../constants/roles.js';

export const allowRoles =
  (...roles) =>
  (req, res, next) => {
    if (!req.user) {
      return next(new AppError('Authentication is required.', 401));
    }

    if (!roles.includes(req.user.role)) {
      return next(new AppError('Forbidden: insufficient permissions.', 403));
    }

    // Req 11/12: an advisor who was removed from (or not yet added to) the advising
    // system keeps their account but loses access to advisor-only features.
    if (
      req.user.role === ROLES.ADVISOR &&
      req.user.advisingStatus &&
      req.user.advisingStatus !== 'active'
    ) {
      return next(new AppError('You are not an active member of the advising system.', 403));
    }

    return next();
  };
