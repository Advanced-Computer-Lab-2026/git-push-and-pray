export const ROLES = Object.freeze({
  NORMAL_STUDENT: 'normal-student',
  ADVISING_STUDENT: 'advising-student',
  ADVISOR: 'advisor',
  COORDINATOR: 'coordinator',
  ADMINISTRATOR: 'administrator',
});
export function distinctRoleLabel(name, role) {
  const label = String(role || '').replaceAll('-', ' ').trim();
  const normalize = value => String(value || '').trim().replace(/\s+/g, ' ').toLowerCase();
  return normalize(label) === normalize(name) ? '' : label;
}
