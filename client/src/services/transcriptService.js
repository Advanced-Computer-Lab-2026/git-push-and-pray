import { apiClient } from './apiClient';

/**
 * Fetches distinct academic years for a student's transcript.
 * @param {string} studentId
 * @returns {Promise<string[]>}
 */
export async function getTranscriptYears(studentId) {
  try {
    const response = await apiClient.get(`/students/${studentId}/transcript-years`);
    const resData = response.data;
    if (!resData.success) {
      throw new Error(resData.message || 'Failed to fetch transcript years');
    }
    return resData.data;
  } catch (error) {
    const message = error.response?.data?.message || error.message || 'Failed to fetch transcript years';
    throw new Error(message);
  }
}

/**
 * Fetches the transcript for a student for a specific academic year.
 * @param {string} studentId
 * @param {string} year
 * @returns {Promise<Array<{ season: string, courses: Array<{ code: string, name: string, creditHours: number, grade: string }> }>>}
 */
export async function getTranscript(studentId, year) {
  try {
    const response = await apiClient.get(`/students/${studentId}/transcript`, {
      params: { year },
    });
    const resData = response.data;
    if (!resData.success) {
      throw new Error(resData.message || 'Failed to fetch transcript');
    }
    return resData.data;
  } catch (error) {
    const message = error.response?.data?.message || error.message || 'Failed to fetch transcript';
    throw new Error(message);
  }
}

