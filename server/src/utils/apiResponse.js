export const success = (res, data, message = 'OK', statusCode = 200) =>
  res.status(statusCode).json({ success: true, message, data });

export const errorResponse = (res, message, statusCode = 400, data) => {
  const body = { success: false, message };
  if (data !== undefined) body.data = data;
  return res.status(statusCode).json(body);
};
