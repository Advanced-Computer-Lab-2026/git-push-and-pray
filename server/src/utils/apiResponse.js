export const success = (res, data, message = 'OK', statusCode = 200) => res.status(statusCode).json({ success: true, message, data });
export const errorResponse = (res, message = 'Request failed.', statusCode = 400) => res.status(statusCode).json({ success: false, message });
