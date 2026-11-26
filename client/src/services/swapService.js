import { apiClient } from './apiClient';

// Requirements 35-39: whole-schedule swap requests (normal students).

// Req 35: submit a request selecting one or more eligible desired groups.
export async function submitSwapRequest(desiredGroups) {
  const { data } = await apiClient.post('/schedules/me/swap-requests', { desiredGroups });
  return data;
}
