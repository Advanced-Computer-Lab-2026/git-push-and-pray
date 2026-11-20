import { apiClient } from './apiClient';

// Reqs 79-82: validation and status workflow of a student's draft schedule (Advisors and Coordinators).
const base = (studentId) => `/schedule-workflow/students/${encodeURIComponent(studentId)}`;

export async function getScheduleValidation(studentId, termId) {
  const { data } = await apiClient.get(`${base(studentId)}/validation`, { params: { termId } });
  return data;
}

export async function markScheduleReady(studentId, termId) {
  const { data } = await apiClient.post(`${base(studentId)}/ready`, null, { params: { termId } });
  return data;
}

export async function processSchedule(studentId, termId) {
  const { data } = await apiClient.post(`${base(studentId)}/process`, null, { params: { termId } });
  return data;
}

export async function reopenSchedule(studentId, reason, termId) {
  const { data } = await apiClient.post(`${base(studentId)}/reopen`, { reason }, { params: { termId } });
  return data;
}
