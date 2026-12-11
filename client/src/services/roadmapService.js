import { apiClient } from './apiClient';

export async function getMyRoadmap() {
  try {
    const { data } = await apiClient.get('/roadmap/me');
    if (!data.success) throw new Error(data.message);
    return data.data;
  } catch (error) {
    throw new Error(error.response?.data?.message || error.message || 'Could not load your degree roadmap.');
  }
}

export async function getStudentRoadmap(studentId) {
  try {
    const { data } = await apiClient.get(`/roadmap/${encodeURIComponent(studentId)}`);
    if (!data.success) throw new Error(data.message);
    return data.data;
  } catch (error) {
    throw new Error(error.response?.data?.message || error.message || 'Could not load the degree roadmap.');
  }
}
