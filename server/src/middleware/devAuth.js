// server/src/middleware/devAuth.js
// TESTING ONLY. Lets a URL say who the user is, for example ?as=USER_ID.
// Remove it once the real login is working.
export function devAuth(req, res, next) {
  if (req.query.as) {
    req.user = { id: String(req.query.as), role: req.query.role || 'advising-student' };
  }
  next();
}