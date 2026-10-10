import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';

export function requireAuth(req, res, next) {
  if (!req.user && env.nodeEnv !== 'production' && req.headers['x-role']) {
    req.user = {
      role: req.headers['x-role'],
      _id: req.headers['x-user-id'] || 'dev-user-id',
    };
  }

  if (!req.user) {
    return next(new AppError('Authentication is required.', 401));
  }

  return next();
}

// Alias used by some route/controller files
export const authenticate = requireAuth;
