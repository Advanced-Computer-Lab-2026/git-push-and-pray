import { apiClient } from './apiClient';

// Req 95: View the status and decision history of an extra-hours request (Advising Student / Advisor / Coordinator).
export async function getExtraHoursStatusHistory(params = {}) {
  const { data } = await apiClient.get('/extra-hours-requests/status-history', { params });
  return data.data.requests;
}
