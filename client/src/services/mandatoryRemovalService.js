import { apiClient } from './apiClient';

// Req 64: an Advisor requests the removal of a mandatory course.
const base = (studentId) => `/advisor-courses/${encodeURIComponent(studentId)}/removal-requests`;

export async function getRemovalRequests(studentId) {
  const { data } = await apiClient.get(base(studentId));
  return data;
}

export async function createRemovalRequest(studentId, payload) {
  const { data } = await apiClient.post(base(studentId), payload);
  return data;
}

// Reqs 65-69: Coordinator views, searches, filters, inspects, and approves/rejects removal requests.
export async function listAllRemovalRequests(params = {}) {
  const cleaned = Object.fromEntries(
    Object.entries(params).filter(([, value]) => value !== undefined && value !== null && String(value).trim() !== '' && value !== 'all'),
  );
  const { data } = await apiClient.get('/mandatory-removal-requests', { params: cleaned });
  return data;
}

export async function getRemovalRequestDetails(requestId) {
  const { data } = await apiClient.get(`/mandatory-removal-requests/${encodeURIComponent(requestId)}`);
  return data;
}

export async function approveRemovalRequest(requestId, responseNote) {
  const { data } = await apiClient.post(`/mandatory-removal-requests/${encodeURIComponent(requestId)}/approve`, {
    responseNote,
  });
  return data;
}

export async function rejectRemovalRequest(requestId, responseNote) {
  const { data } = await apiClient.post(`/mandatory-removal-requests/${encodeURIComponent(requestId)}/reject`, {
    responseNote,
  });
  return data;
}
