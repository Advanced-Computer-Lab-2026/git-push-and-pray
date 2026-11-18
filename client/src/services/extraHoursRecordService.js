import { apiClient } from './apiClient';

export async function getExtraHoursRecords(filters = {}) {
  const { data } = await apiClient.get('/extra-hours-records', { params: filters });
  return data;
}
