import { apiClient } from './apiClient';

// Req 63: Advisor / Coordinator selects mandatory courses (and checks credit allowance) for a draft schedule.
const base = (studentId) => `/advisor-courses/${encodeURIComponent(studentId)}/draft-selection`;

export async function openDraftSchedule(studentId, termId) {
  const { data } = await apiClient.post(base(studentId), { termId });
  return data;
}

export async function saveBachelorProject(studentId, termId, courseId) {
  const { data } = await apiClient.put(`${base(studentId)}/bachelor-project`, { termId, courseId });
  return data;
}

export async function requestBachelorCompanions(studentId, termId, courseIds) {
  const { data } = await apiClient.post(`${base(studentId)}/bachelor-project/companions`, { termId, courseIds });
  return data;
}

export async function getDraftCourseSelection(studentId, termId = null) {
  const params = termId ? { termId } : undefined;
  const { data } = await apiClient.get(base(studentId), { params });
  return data;
}

export async function selectMandatoryCourses(studentId, courseIds, termId = null) {
  const payload = termId ? { courseIds, termId } : { courseIds };
  const { data } = await apiClient.put(`${base(studentId)}/mandatory`, payload);
  return data;
}

export async function addNonMandatoryCourse(studentId, payload) {
  const { data } = await apiClient.post(`${base(studentId)}/non-mandatory`, payload);
  return data;
}

export async function saveDraftSchedule(studentId, termId) {
  const { data } = await apiClient.put(base(studentId), { termId });
  return data;
}

export async function removeDraftCourse(studentId, courseId, termId) {
  const { data } = await apiClient.delete(`${base(studentId)}/non-mandatory/${encodeURIComponent(courseId)}`, { params: { termId } });
  return data;
}

