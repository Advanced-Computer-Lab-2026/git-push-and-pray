// server/middleware/devAuth.js
// DEV ONLY: lets a URL say who the user is, e.g. ?as=USER_ID
export function devAuth(req, res, next) {
  if (req.query.as) {
    req.user = { id: String(req.query.as), role: req.query.role || 'advising-student' };
  }
  next();
}