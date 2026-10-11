// server/utils/access.js
// Reqs 54-56: an Advising Student may see only their own records.
// Advisors and Coordinators may see any advising student.

const STAFF_ROLES = ['advisor', 'coordinator'];
const ADVISING_STUDENT_ROLE = 'advising-student';

// Route guard for /students/:studentId/... record endpoints: an Advising Student asking for
// anyone else's records gets 403 before any lookup, so the response never reveals whether
// that ID exists (and malformed IDs cannot reach the database).
export function ownRecordsOnly(req, res, next) {
  if (req.user?.role === ADVISING_STUDENT_ROLE) {
    const ownId = String(req.user.id || req.user._id || '');
    if (!ownId || String(req.params.studentId) !== ownId) {
      return res.status(403).json({ success: false, message: 'You may only view your own academic records.' });
    }
  }
  return next();
}

export function canViewStudent(viewer, targetUser) {
  if (!viewer || !targetUser) return false;
  if (targetUser.role !== ADVISING_STUDENT_ROLE) return false;

  const viewerId = viewer.id || viewer._id;
  const targetId = targetUser._id || targetUser.id;

  // An advising student may view only their own record
  if (viewer.role === ADVISING_STUDENT_ROLE) {
    return Boolean(viewerId && targetId && String(viewerId) === String(targetId));
  }

  // Advisors and coordinators may view any advising student
  return STAFF_ROLES.includes(viewer.role);
}
