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

// Req 83: Advisor checks extra-hours eligibility for an advising student
export async function getStudentExtraHoursEligibility(studentId) {
  const { data } = await apiClient.get(
    `/extra-hours-requests/students/${encodeURIComponent(studentId)}/eligibility`,
  );
  return data.data;
}

// Req 83: Advisor submits an extra-hours request for an advising student
export async function submitExtraHoursRequest(studentId, payload) {
  const { data } = await apiClient.post(
    `/extra-hours-requests/students/${encodeURIComponent(studentId)}`,
    payload,
  );
  return data.data?.request ?? data.data;
}

// Req 84, 85, 86: Coordinator views, searches (by student ID), and filters extra-hours requests
export async function getCoordinatorExtraHoursRequests(filters = {}) {
  const cleanedFilters = {};
  for (const [key, value] of Object.entries(filters)) {
    if (value !== undefined && value !== null && value !== '' && value !== 'All') {
      cleanedFilters[key] = value;
    }
  }
  const { data } = await apiClient.get('/extra-hours-requests', { params: cleanedFilters });
  return data.data?.requests ?? [];
}

// Req 84: Get single extra-hours request details
export async function getExtraHoursRequestDetails(id) {
  const { data } = await apiClient.get(`/extra-hours-requests/${encodeURIComponent(id)}`);
  return data.data?.request ?? data.data;
}

// Req 87: Coordinator approves or rejects an extra-hours request and provides a response note
export async function decideExtraHoursRequest(id, { decision, responseNote } = {}) {
  const { data } = await apiClient.patch(
    `/extra-hours-requests/${encodeURIComponent(id)}/decision`,
    { decision, responseNote },
  );
  return data.data?.request ?? data.data;
}

export async function approveExtraHoursRequest(id, { responseNote } = {}) {
  const { data } = await apiClient.post(
    `/extra-hours-requests/${encodeURIComponent(id)}/approve`,
    { responseNote },
  );
  return data.data?.request ?? data.data;
}

export async function rejectExtraHoursRequest(id, { responseNote } = {}) {
  const { data } = await apiClient.post(
    `/extra-hours-requests/${encodeURIComponent(id)}/reject`,
    { responseNote },
  );
  return data.data?.request ?? data.data;
}
