import { apiClient } from './apiClient';

// Requirements 40-48: advising-student slot-change requests.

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

// Reqs 43-45: Advisor / Coordinator listing, search and filtering of advising-student requests.
export async function listStaffSlotChangeRequests(params = {}) {
  const { data } = await apiClient.get('/slot-change-requests', { params });
  return data;
}

// Req 46: retrieve details of a single advising-student slot-change request.
export async function getSlotChangeRequestDetails(requestId) {
  const { data } = await apiClient.get(`/slot-change-requests/${encodeURIComponent(requestId)}`);
  return data;
}

// Req 47: compare the student's current slot with available alternatives, remaining seats and timetable clashes.
export async function getSlotChangeAlternatives(requestId) {
  const { data } = await apiClient.get(
    `/slot-change-requests/${encodeURIComponent(requestId)}/alternatives`,
  );
  return data;
}

// Req 48: approve or reject an advising-student slot-change request with an optional response note.
export async function decideSlotChangeRequest(requestId, payload) {
  const { data } = await apiClient.post(
    `/slot-change-requests/${encodeURIComponent(requestId)}/decision`,
    payload,
  );
  return data;
}
