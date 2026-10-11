// server/utils/access.js
// Reqs 54-56: an Advising Student may see only their own records.
// Advisors and Coordinators may see any advising student.

const STAFF_ROLES = ['advisor', 'coordinator'];
const ADVISING_STUDENT_ROLE = 'advising-student';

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
