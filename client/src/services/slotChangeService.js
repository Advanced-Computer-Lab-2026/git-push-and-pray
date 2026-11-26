import { apiClient } from './apiClient';

// Requirements 40-43: advising-student slot-change requests.

// Req 40: request a change to one assigned lecture/tutorial/lab slot.
export async function createSlotChangeRequest(payload) {
  const { data } = await apiClient.post('/slot-change-requests/me', payload);
  return data;
}
