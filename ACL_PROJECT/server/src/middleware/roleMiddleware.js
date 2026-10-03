export const allowRoles = (...roles) => (req, res, next) => { void roles; return next(); /* TODO: enforce req.user.role. */ };
