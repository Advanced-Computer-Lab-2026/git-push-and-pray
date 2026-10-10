import { apiClient } from './apiClient';

export async function getMySchedule() {
  const response = await apiClient.get('/schedules/me');
  return response.data;
}

export async function getCourseDetails(courseCode) {
  const response = await apiClient.get(`/schedules/me/courses/${encodeURIComponent(courseCode)}`);
  return response.data;
}

export async function getSwapGroups() {
  const response = await apiClient.get('/schedules/me/swap-groups');
  return response.data;
}