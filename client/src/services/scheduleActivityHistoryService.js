import { apiClient } from './apiClient';

function historyParams(filters) {
  return Object.fromEntries(
    Object.entries(filters)
      .filter(([, value]) => typeof value === 'string' && value.trim())
      .map(([key, value]) => [key, value.trim()]),
  );
}

export async function listScheduleActivityHistory(filters = {}) {
  const params = historyParams(filters);
  const { data } = await apiClient.get('/schedule-activity-history', { params });
  return data;
}

export async function exportScheduleActivityHistoryCsv(filters = {}) {
  const params = historyParams(filters);
  return apiClient.get('/schedule-activity-history/export', { params, responseType: 'blob' });
}
