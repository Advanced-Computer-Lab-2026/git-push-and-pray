import { apiClient } from './apiClient';

// Requirements 103-111: graduation plans and exit-exam requests.

// Req 103 builder data: remaining/failed courses, next terms and hour limits.
export async function getStudentGraduationStatus(studentId) {
  const { data } = await apiClient.get(
    `/graduation/students/${encodeURIComponent(studentId)}/remaining`,
  );
  return data;
}

// Reqs 110/111: role-scoped plan listing with Coordinator filters.
export async function listGraduationPlans(params = {}) {
  const cleaned = Object.fromEntries(
    Object.entries(params).filter(
      ([, value]) => value !== undefined && value !== null && String(value).trim() !== '' && value !== 'all',
    ),
  );
  const { data } = await apiClient.get('/graduation/plans', { params: cleaned });
  return data;
}

export async function getGraduationPlan(planId) {
  const { data } = await apiClient.get(`/graduation/plans/${encodeURIComponent(planId)}`);
  return data;
}

// Reqs 103/106: create (starts as a private draft).
export async function createGraduationPlan(payload) {
  const { data } = await apiClient.post('/graduation/plans', payload);
  return data;
}

// Req 104: update a draft.
export async function updateGraduationPlan(planId, payload) {
  const { data } = await apiClient.put(`/graduation/plans/${encodeURIComponent(planId)}`, payload);
  return data;
}

// Req 105: delete a draft.
export async function deleteGraduationPlan(planId) {
  const { data } = await apiClient.delete(`/graduation/plans/${encodeURIComponent(planId)}`);
  return data;
}

// Req 107: submit. On 422 the API responds with data.errors = [{ field, message }].
export async function submitGraduationPlan(planId) {
  const { data } = await apiClient.post(`/graduation/plans/${encodeURIComponent(planId)}/submit`);
  return data;
}

// Req 108: exit-exam request for the single remaining failed course.
export async function requestExitExam(studentId, payload) {
  const { data } = await apiClient.post(
    `/graduation/students/${encodeURIComponent(studentId)}/exit-exam-requests`,
    payload,
  );
  return data;
}

export async function listMyExitExams() {
  const { data } = await apiClient.get('/graduation/exit-exam-requests/mine');
  return data;
}

// Req 109: Coordinator review.
export async function listAllExitExams(params = {}) {
  const cleaned = Object.fromEntries(
    Object.entries(params).filter(
      ([, value]) => value !== undefined && value !== null && String(value).trim() !== '' && value !== 'all',
    ),
  );
  const { data } = await apiClient.get('/graduation/exit-exam-requests', { params: cleaned });
  return data;
}

export async function approveExitExam(requestId, responseNote) {
  const { data } = await apiClient.post(`/graduation/exit-exam-requests/${encodeURIComponent(requestId)}/approve`, {
    responseNote,
  });
  return data;
}

export async function rejectExitExam(requestId, responseNote) {
  const { data } = await apiClient.post(`/graduation/exit-exam-requests/${encodeURIComponent(requestId)}/reject`, {
    responseNote,
  });
  return data;
}
