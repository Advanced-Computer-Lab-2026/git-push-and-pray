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
