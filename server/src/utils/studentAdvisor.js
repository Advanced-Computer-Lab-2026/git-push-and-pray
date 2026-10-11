import { ROLES } from '../constants/roles.js';

// Reqs 4, 6, 14, 15: only advising students have an assigned advisor ("when applicable").
// Responses about a normal student never carry advisor data, even if a stale reference
// is still stored on the profile.
export const canHaveAdvisor = (role) => role === ROLES.ADVISING_STUDENT;

// A student profile for an API response: the advisor and advisor history are removed
// unless the student is an advising student.
export function presentProfileAdvisor(profile, role) {
  if (!profile) return profile;
  const plain = typeof profile.toJSON === 'function' ? profile.toJSON() : { ...profile };
  if (canHaveAdvisor(role)) return plain;
  return { ...plain, advisor: null, advisorHistory: [] };
}
