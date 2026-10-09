import { apiClient } from './apiClient';

export async function getStudents(criteria = {}) {
  const { search = '', filters = {} } = typeof criteria === 'string'
    ? { search: criteria }
    : criteria || {};
  const { advisor, assignedAdvisor, ...otherFilters } = filters;
  const params = Object.fromEntries(
    Object.entries({
      search: String(search || '').trim(),
      ...otherFilters,
      assignedAdvisor: advisor ?? assignedAdvisor,
    }).filter(([, value]) => value !== undefined && value !== null && value !== ''),
  );
  const { data } = await apiClient.get('/students', { params });
  return data;
}

export async function setStudentAccountStatus(studentId, accountStatus) {
  const { data } = await apiClient.patch(`/students/${encodeURIComponent(studentId)}/account-status`, {
    accountStatus,
  });
  return data.data;
}

export async function getStudentById(studentId) {
  const { data } = await apiClient.get(`/students/${encodeURIComponent(studentId)}`);
  return data;
}

export async function getStudentProfile() {
  const { data } = await apiClient.get('/students/profile');
  return data;
}

