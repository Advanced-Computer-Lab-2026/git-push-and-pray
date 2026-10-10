import { apiClient } from './apiClient';

export async function getMandatoryCourseCandidates(studentId) {
  const { data } = await apiClient.get(
    `/advisor-courses/${encodeURIComponent(studentId)}/mandatory-course-candidates`,
  );
  return data;
}
