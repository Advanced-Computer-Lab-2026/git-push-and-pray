export const success = (res, data, message = 'OK', statusCode = 200) => res.status(statusCode).json({ success: true, message, data });

export const errorResponse = (res, message = 'Internal server error', statusCode = 500) => res.status(statusCode).json({ success: false, message });

export const error = errorResponse;
