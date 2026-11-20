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
