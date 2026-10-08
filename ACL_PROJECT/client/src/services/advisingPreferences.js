import { apiClient } from './apiClient';

export async function saveSchedulingPreferences(termId, preferences) {
  const response = await apiClient.put('/advising/preferences', { termId, preferences });
  return response.data.data;
}
