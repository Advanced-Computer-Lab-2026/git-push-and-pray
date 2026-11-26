import { apiClient } from './apiClient';

// Requirements 35-39: whole-schedule swap requests (normal students).

// Req 35: submit a request selecting one or more eligible desired groups.
export async function submitSwapRequest(desiredGroups) {
  const { data } = await apiClient.post('/schedules/me/swap-requests', { desiredGroups });
  return data;
}

// Req 38: my submitted / completed / withdrawn / expired requests.
export async function listMySwapRequests() {
  const { data } = await apiClient.get('/schedules/me/swap-requests');
  return data;
}

// Req 39: withdraw my open request.
export async function withdrawSwapRequest(requestId) {
  const { data } = await apiClient.post(`/schedules/me/swap-requests/${encodeURIComponent(requestId)}/withdraw`);
  return data;
}

// Req 36: open requests I am eligible to complete (requester is anonymous).
export async function listOpenSwapRequests() {
  const { data } = await apiClient.get('/schedules/swap-requests/open');
  return data;
}

// Req 37: complete an eligible open request (first valid completion wins).
export async function completeSwapRequest(requestId) {
  const { data } = await apiClient.post(`/schedules/swap-requests/${encodeURIComponent(requestId)}/complete`);
  return data;
}
