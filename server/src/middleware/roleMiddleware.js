import { errorResponse } from '../utils/apiResponse.js';

export const allowRoles = (...roles) => (req, res, next) => {
  if (!req.user) {
    return errorResponse(res, 'Authentication is required.', 401);
  }

  if (!roles.includes(req.user.role)) {
    return errorResponse(res, 'You are not authorized to access this resource.', 403);
  }

  return next();
};
