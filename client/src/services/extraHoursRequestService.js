import { apiClient } from './apiClient';

// Req 88: the Advising Student's Coordinator-approved extra-hours requests.
export async function getApprovedExtraHoursRequests() {
  const { data } = await apiClient.get('/extra-hours-requests/approved');
  return data.data.requests;
}

export async function getApprovedExtraHoursRequest(id) {
  const { data } = await apiClient.get(`/extra-hours-requests/approved/${encodeURIComponent(id)}`);
  return data.data.request;
}
