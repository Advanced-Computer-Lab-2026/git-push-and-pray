import { apiClient } from './apiClient';

// Peer Tutor Program API. Every call returns `data.data` or throws an Error with the server message.
async function call(method, url, body, config) {
  try {
    const { data } = await apiClient.request({ method, url: `/peer-tutor${url}`, data: body, ...config });
    if (!data.success) throw new Error(data.message);
    return data.data;
  } catch (error) {
    throw new Error(error.response?.data?.message || error.message || 'Peer tutor request failed.');
  }
}

const qs = (params = {}) => {
  const search = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== ''));
  return search.toString() ? `?${search}` : '';
};

export const peerTutorApi = {
  // Admin
  getPolicy: () => call('get', '/policy'),
  savePolicy: (policy) => call('put', '/policy', policy),
  getResults: () => call('get', '/results'),
  // Tutor applications
  checkEligibility: (courseId) => call('get', `/eligibility${qs({ courseId })}`),
  applyAsTutor: (courseId) => call('post', '/tutor-profiles', { courseId }),
  myTutorProfiles: (page) => call('get', `/tutor-profiles/me${qs({ page })}`),
  tutorProfiles: (params) => call('get', `/tutor-profiles${qs(params)}`),
  decideTutors: (ids, decision) => call('post', '/tutor-profiles/decision', { ids, decision }),
  // Find a tutor and pairings
  searchCourses: (q, page) => call('get', `/courses${qs({ q, page })}`),
  searchAllCourses: (q) => call('get', `/courses${qs({ q, all: 1 })}`),
  courseTutors: (courseId, page) => call('get', `/courses/${courseId}/tutors${qs({ page })}`),
  requestPairing: (tutorId, courseId) => call('post', '/pairings', { tutorId, courseId }),
  pairings: (params) => call('get', `/pairings${qs(params)}`),
  pairing: (id) => call('get', `/pairings/${id}`),
  decidePairings: (ids, decision, rewardType) => call('post', '/pairings/decision', { ids, decision, rewardType }),
  setRewardType: (id, rewardType) => call('patch', `/pairings/${id}/reward-type`, { rewardType }),
  suggestedTimes: (id) => call('get', `/pairings/${id}/suggested-times`),
  // Sessions and messages
  sessions: (id, page) => call('get', `/pairings/${id}/sessions${qs({ page })}`),
  scheduleSession: (id, start, end) => call('post', `/pairings/${id}/sessions`, { start, end }),
  confirmSession: (sessionId, rating) => call('post', `/sessions/${sessionId}/confirm`, rating ? { rating } : {}),
  messages: (id, page) => call('get', `/pairings/${id}/messages${qs({ page })}`),
  sendMessage: (id, text) => call('post', `/pairings/${id}/messages`, { text }),
  // Material and tests
  uploadMaterial: (material) => call('post', '/materials', material),
  uploadMaterialPdf: (formData) => call('post', '/materials/pdf', formData),
  materials: (params) => call('get', `/materials${qs(params)}`),
  generateTest: (materialId) => call('post', `/materials/${materialId}/generate`),
  tests: (params) => call('get', `/tests${qs(params)}`),
  test: (id) => call('get', `/tests/${id}`),
  saveTest: (id, questions) => call('put', `/tests/${id}`, { questions }),
  approveTest: (id) => call('post', `/tests/${id}/approve`),
  submitAttempt: (id, body) => call('post', `/tests/${id}/attempts`, body),
  myAttempts: (page) => call('get', `/attempts/me${qs({ page })}`),
  report: (attemptId) => call('get', `/attempts/${attemptId}/report`),
};
