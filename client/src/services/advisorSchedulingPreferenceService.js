import { apiClient } from './apiClient';

export const DEFAULT_WEEKDAY = 'Monday';
export const DEFAULT_SLOT = { dayOfWeek: DEFAULT_WEEKDAY, startTime: '09:00', endTime: '11:00', isAvailable: true };

export async function submitAdvisorSchedulingPreferences(payload) {
  const { data } = await apiClient.post('/submit_update_advisor_sch_pref', payload);
  return data;
}

export async function listAdvisorSchedulingPreferences(filters = {}) {
  const { data } = await apiClient.get('/submit_update_advisor_sch_pref', { params: filters });
  return data;
}

export async function getAdvisorSchedulingPreference(id) {
  const { data } = await apiClient.get(`/submit_update_advisor_sch_pref/${id}`);
  return data;
}

export async function updateAdvisorSchedulingPreference(id, payload) {
  const { data } = await apiClient.put(`/submit_update_advisor_sch_pref/${id}`, payload);
  return data;
}
