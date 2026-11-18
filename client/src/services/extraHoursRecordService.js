import { apiClient } from './apiClient';

export async function getExtraHoursRecords(q = '') {
  const { data } = await apiClient.get('/extra-hours-records', { params: { q } });
  return data;
}
