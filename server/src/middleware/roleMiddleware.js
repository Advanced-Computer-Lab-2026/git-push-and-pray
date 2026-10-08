import { errorResponse } from '../utils/apiResponse.js';

export const allowRoles = (...roles) => (req, res, next) => {
  if (!req.user || !req.user.role) {
    return errorResponse(res, 'Authentication required.', 401);
  }

  if (!roles.includes(req.user.role)) {
    return errorResponse(res, 'You do not have permission to access this resource.', 403);
  }

  return next();
};
