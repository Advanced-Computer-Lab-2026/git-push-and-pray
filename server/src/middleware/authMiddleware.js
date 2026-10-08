export function requireAuth(req, res, next) {
  if (req.headers['x-role']) {
    req.user = {
      role: req.headers['x-role'],
      _id: req.headers['x-user-id'] || 'dev-user-id',
    };
  }
  return next(); /* TODO: verify access token and attach req.user. */
}
