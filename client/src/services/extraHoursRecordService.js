import { apiClient } from './apiClient';

export async function getExtraHoursRecords() {
  const { data } = await apiClient.get('/extra-hours-records');
  return data;
}
