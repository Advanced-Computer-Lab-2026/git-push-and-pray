import { apiClient } from './apiClient';

export const DEFAULT_WEEKDAY = 'Monday';
export const DEFAULT_SLOT = { dayOfWeek: DEFAULT_WEEKDAY, startTime: '09:00', endTime: '11:00', isAvailable: true };

export async function submitStudentSchedulingPreferences(payload) {
  const { data } = await apiClient.post('/student-scheduling-preferences', payload);
  return data;
}

export async function listStudentSchedulingPreferences(filters = {}) {
  const { data } = await apiClient.get('/student-scheduling-preferences', { params: filters });
  return data;
}

export async function getStudentSchedulingPreference(id) {
  const { data } = await apiClient.get(`/student-scheduling-preferences/${id}`);
  return data;
}

export async function updateStudentSchedulingPreference(id, payload) {
  const { data } = await apiClient.put(`/student-scheduling-preferences/${id}`, payload);
  return data;
}
