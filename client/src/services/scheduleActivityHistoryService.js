import { apiClient } from './apiClient';

export async function listScheduleActivityHistory(filters = {}) {
  const params = Object.fromEntries(
    Object.entries(filters)
      .filter(([, value]) => typeof value === 'string' && value.trim())
      .map(([key, value]) => [key, value.trim()]),
  );
  const { data } = await apiClient.get('/schedule-activity-history', { params });
  return data;
}
