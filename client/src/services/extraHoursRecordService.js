import { apiClient } from './apiClient';

export async function getExtraHoursRecords(filters = {}) {
  const { data } = await apiClient.get('/extra-hours-records', { params: filters });
  return data;
}

export async function getExtraHoursRecordDetails(requestId) {
  const { data } = await apiClient.get(
    `/extra-hours-records/${encodeURIComponent(requestId)}`,
  );
  return data;
}
