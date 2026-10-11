// server/utils/access.js
// A student may only see their own records. Advisors may see any student.

const STAFF_ROLES = ['advisor', 'coordinator'];
const STUDENT_ROLES = ['advising-student', 'normal-student'];
const ADVISING_STUDENT_ROLE = 'advising-student';

export function canViewStudent(viewer, targetUser) {
  if (!viewer || !targetUser) return false;

  const viewerId = viewer.id || viewer._id;
  const targetId = targetUser._id || targetUser.id;

  // An advising student or normal student may view only their own record
  if (viewerId && targetId && String(viewerId) === String(targetId)) {
    return STUDENT_ROLES.includes(targetUser.role);
  }

  // Advisors and coordinators may view any advising student
  if (STAFF_ROLES.includes(viewer.role)) {
    return targetUser.role === ADVISING_STUDENT_ROLE;
  }

  return false;
}
