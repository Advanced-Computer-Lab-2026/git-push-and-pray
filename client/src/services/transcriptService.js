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
// Downloads the transcript PDF for a student and year.
export async function downloadTranscriptPdf(studentId, year) {
  const response = await fetch(
    `http://localhost:5000/api/students/${studentId}/transcript/pdf?year=${encodeURIComponent(year)}`,
    { credentials: 'include' }
  );

  if (!response.ok) {
    const json = await response.json().catch(() => ({}));
    throw new Error(json.message || 'Could not download the transcript.');
  }

  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `transcript-${studentId}-${year.replace('/', '-')}.pdf`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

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

