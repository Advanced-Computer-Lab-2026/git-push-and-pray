// server/utils/access.js
// A student may only see their own records. Advisors may see any student.

const STAFF_ROLES = ['advisor', 'coordinator'];
const ADVISING_STUDENT_ROLE = 'advising-student';

export function canViewStudent(viewer, targetUser) {
  if (!viewer || !targetUser) return false;

  const targetIsAdvisingStudent = targetUser.role === ADVISING_STUDENT_ROLE;

  const viewerId = viewer.id || viewer._id;
  const targetId = targetUser._id || targetUser.id;

  // A student may view only their own record, and only if they are an advising student
  if (viewerId && targetId && String(viewerId) === String(targetId)) return targetIsAdvisingStudent;

  // Advisors and coordinators may view any advising student
  if (STAFF_ROLES.includes(viewer.role)) return targetIsAdvisingStudent;

  return false;
}
