import { apiClient } from './apiClient';

/**
 * Fetch all students with optional filters (role, search, assigned).
 * @param {Object} params
 * @returns {Promise<Object>}
 */
export async function listStudents(params = {}) {
  const { data } = await apiClient.get('/students', { params });
  return data;
}

export const getStudents = listStudents;

/**
 * Fetch single student by profile ID or student ID.
 * @param {string} id
 * @returns {Promise<Object>}
 */
export async function getStudentById(id) {
  const { data } = await apiClient.get(`/students/${id}`);
  return data;
}

/**
 * Assign or reassign an advisor to an advising student.
 * @param {string} studentId
 * @param {string|Object} advisorIdentifier - Can be advisorId, advisorEmail, or { advisorId, advisorEmail }
 * @returns {Promise<Object>}
 */
export async function assignAdvisor(studentId, advisorIdentifier) {
  let payload = {};
  if (typeof advisorIdentifier === 'object' && advisorIdentifier !== null) {
    payload = advisorIdentifier;
  } else if (String(advisorIdentifier).includes('@')) {
    payload = { advisorEmail: String(advisorIdentifier).trim().toLowerCase() };
  } else {
    payload = { advisorId: String(advisorIdentifier).trim() };
  }

  const { data } = await apiClient.put(`/students/${studentId}/advisor`, payload);
  return data;
}

export const reassignAdvisor = assignAdvisor;
