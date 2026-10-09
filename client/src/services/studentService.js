import { apiClient } from './apiClient';

export async function getStudents(search = '') {
  const query = String(search || '').trim();
  const params = query ? { search: query } : undefined;
  const { data } = await apiClient.get('/students', { params });
  return data;
}
