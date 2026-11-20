import apiClient from './apiClient';

export async function getStudentScheduleHistory(studentId) {
  const { data } = await apiClient.get(`/schedule-history/student/${encodeURIComponent(studentId)}`);
  return data.data;
}

export async function getScheduleActivityHistory(params = {}) {
  const { data } = await apiClient.get('/schedule-history', { params });
  return data.data;
}
