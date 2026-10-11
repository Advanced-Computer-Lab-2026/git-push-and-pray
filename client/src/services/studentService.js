import { apiClient } from './apiClient';

/**
 * Fetch all students with optional filters or query string.
 * Supports both criteria object { search, filters } and raw params.
 * @param {Object|string} criteria
 * @returns {Promise<Object>}
 */
export async function getStudents(criteria = {}) {
  let params;
  if (typeof criteria === 'string') {
    params = { search: criteria.trim() };
  } else if (criteria && (criteria.filters !== undefined || criteria.search !== undefined)) {
    const { search = '', filters = {} } = criteria;
    const { advisor, assignedAdvisor, ...otherFilters } = filters;
    params = Object.fromEntries(
      Object.entries({
        search: String(search || '').trim(),
        ...otherFilters,
        assignedAdvisor: advisor ?? assignedAdvisor,
      }).filter(([, value]) =>
        value !== undefined &&
        value !== null &&
        value !== '' &&
        String(value).trim().toLowerCase() !== 'all',
      ),
    );
  } else {
    params = criteria || {};
  }
  const { data } = await apiClient.get('/students', { params });
  return data;
}

export const listStudents = getStudents;

/**
 * Fetch single student by profile ID or student ID.
 * @param {string} id
 * @returns {Promise<Object>}
 */
export async function getStudentById(id) {
  const { data } = await apiClient.get(`/students/${encodeURIComponent(id)}`);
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

  const { data } = await apiClient.put(`/students/${encodeURIComponent(studentId)}/advisor`, payload);
  return data;
}

export const reassignAdvisor = assignAdvisor;

/**
 * Update account status for a student.
 * @param {string} studentId
 * @param {string} accountStatus
 * @returns {Promise<Object>}
 */
export async function setStudentAccountStatus(studentId, accountStatus) {
  const { data } = await apiClient.patch(`/students/${encodeURIComponent(studentId)}/account-status`, {
    accountStatus,
  });
  return data.data;
}

export async function getStudentProfile() {
  const { data } = await apiClient.get('/students/profile');
  return data;
}
/**
 * Req 15: the logged-in advising student's assigned advisor ({ advisor: { fullName, email } | null }).
 * @returns {Promise<Object>}
 */
export async function getMyAdvisor() {
  const { data } = await apiClient.get('/students/me/advisor');
  return data;
}
