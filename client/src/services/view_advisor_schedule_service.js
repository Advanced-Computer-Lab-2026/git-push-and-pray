import { apiClient } from './apiClient';

export const advisingService = {
  async getStudentPreferences(studentId, termId) {
    const response = await apiClient.get(
      `/advising/students/${encodeURIComponent(studentId)}/preferences`,
      { params: { termId } }
    );
    return response.data;
  },
};
