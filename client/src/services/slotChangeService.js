import { apiClient } from './apiClient';

// Requirements 40-43: advising-student slot-change requests.

// Req 40: request a change to one assigned lecture/tutorial/lab slot.
export async function createSlotChangeRequest(payload) {
  const { data } = await apiClient.post('/slot-change-requests/me', payload);
  return data;
}

// Req 41: my requests, statuses and the Advisor/Coordinator response.
export async function listMySlotChangeRequests() {
  const { data } = await apiClient.get('/slot-change-requests/me');
  return data;
}

// Req 42: withdraw my pending request.
export async function withdrawSlotChangeRequest(requestId) {
  const { data } = await apiClient.post(
    `/slot-change-requests/me/${encodeURIComponent(requestId)}/withdraw`,
  );
  return data;
}

// Req 43: Advisor / Coordinator listing of advising-student requests.
export async function listStaffSlotChangeRequests() {
  const { data } = await apiClient.get('/slot-change-requests');
  return data;
}

export async function reviewStaffSlotChangeRequest(requestId) {
  const { data } = await apiClient.get(`/slot-change-requests/${encodeURIComponent(requestId)}`);
  return data;
}

export async function decideStaffSlotChangeRequest(requestId, decision) {
  const { data } = await apiClient.post(`/slot-change-requests/${encodeURIComponent(requestId)}/decision`, decision);
  return data;
}
