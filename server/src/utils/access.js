// server/utils/access.js
// A student may only see their own records. Advisors may see any student.
export function canViewStudent(user, studentId) {
  if (!user) return false;
  if (user.role === 'advisor') return true;
  return String(user.id) === String(studentId);
}