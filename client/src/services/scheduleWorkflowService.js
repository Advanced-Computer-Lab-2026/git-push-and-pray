import { apiClient } from './apiClient';

// Reqs 79-82: validation and status workflow of a student's draft schedule (Advisors and Coordinators).
const base = (studentId) => `/schedule-workflow/students/${encodeURIComponent(studentId)}`;

export async function getScheduleValidation(studentId) {
  const { data } = await apiClient.get(`${base(studentId)}/validation`);
  return data;
}

export async function markScheduleReady(studentId) {
  const { data } = await apiClient.post(`${base(studentId)}/ready`);
  return data;
}

export async function processSchedule(studentId) {
  const { data } = await apiClient.post(`${base(studentId)}/process`);
  return data;
}

export async function reopenSchedule(studentId, reason) {
  const { data } = await apiClient.post(`${base(studentId)}/reopen`, { reason });
  return data;
}
