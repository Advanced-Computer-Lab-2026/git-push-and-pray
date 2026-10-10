// server/utils/access.js
// A student may only see their own records. Advisors may see any student.

const STAFF_ROLES = ['advisor', 'coordinator'];
const ADVISING_STUDENT_ROLE = 'advising-student';

export function canViewStudent(viewer, targetUser) {
  if (!viewer || !targetUser) return false;

  const targetIsAdvisingStudent = targetUser.role === ADVISING_STUDENT_ROLE;

  // A student may view only their own record, and only if they are an advising student
  if (String(viewer.id) === String(targetUser._id)) return targetIsAdvisingStudent;

  // Advisors and coordinators may view any advising student
  if (STAFF_ROLES.includes(viewer.role)) return targetIsAdvisingStudent;

  return false;
}
