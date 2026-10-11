import { AppError } from '../utils/AppError.js';

export function notFound(req, res, next) { next(new AppError(`Route not found: ${req.method} ${req.originalUrl}`, 404)); }
export function errorHandler(error, req, res, next) { void req; void next; const status = error.statusCode || 500; res.status(status).json({ success: false, message: error.message || 'Internal server error', data: null }); }
