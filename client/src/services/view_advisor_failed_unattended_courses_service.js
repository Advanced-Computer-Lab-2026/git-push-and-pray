import { apiClient } from './apiClient';

export async function getMandatoryCourseCandidates(studentId) {
  const { data } = await apiClient.get(
    `/students/${encodeURIComponent(studentId)}/mandatory-course-candidates`,
  );
  return data;
}
