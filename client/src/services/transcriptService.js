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
  let blob;
  try {
    const response = await apiClient.get(`/students/${studentId}/transcript/pdf`, {
      params: { year },
      responseType: 'blob',
    });
    blob = response.data;
  } catch (error) {
    // Error bodies arrive as a Blob too; read the JSON message out of it.
    const text = await error.response?.data?.text?.().catch(() => '');
    let message = '';
    try {
      message = JSON.parse(text || '{}').message;
    } catch {
      message = '';
    }
    throw new Error(message || 'Could not download the transcript.');
  }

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

