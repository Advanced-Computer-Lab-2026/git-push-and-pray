import { apiClient } from './apiClient';

export const DEFAULT_TIME_RANGE = { start: '09:00', end: '11:00' };

// Req 57: terms the advising student can plan for, each with its advising deadline
export async function listPreferenceTerms() {
  const { data } = await apiClient.get('/student-scheduling-preferences/terms');
  return data;
}

// Req 57: the student's saved preferences for one term
export async function getMySchedulingPreferences(termId) {
  const { data } = await apiClient.get('/student-scheduling-preferences', { params: { termId } });
  return data;
}

// Req 57: submit or update preferences for a term (before its advising deadline)
export async function saveMySchedulingPreferences(termId, preferences) {
  const { data } = await apiClient.put('/student-scheduling-preferences', { termId, preferences });
  return data;
}
