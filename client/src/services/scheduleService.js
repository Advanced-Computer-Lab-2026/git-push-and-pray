import { apiClient } from './apiClient';

export async function getMySchedule() {
  const response = await apiClient.get('/schedules/me');
  return response.data;
}

export async function getCourseDetails(courseCode) {
  const response = await apiClient.get(`/schedules/me/courses/${encodeURIComponent(courseCode)}`);
  return response.data;
}

export async function getSwapGroups() {
  const response = await apiClient.get('/schedules/me/swap-groups');
  return response.data;
}

export async function getProcessedSchedule() {
  const response = await apiClient.get('/schedules/me/processed');
  return response.data;
}

export async function downloadProcessedSchedulePdf() {
  let response;
  try {
    response = await apiClient.get('/schedules/me/processed?format=pdf', {
      responseType: 'blob',
    });
  } catch (error) {
    let message = error.response?.data?.message;
    const responseData = error.response?.data;
    if (typeof Blob !== 'undefined' && responseData instanceof Blob) {
      try {
        const json = JSON.parse(await responseData.text());
        message = json.message || message;
      } catch {
        // Keep the message already available from the request error.
      }
    }
    throw new Error(message || error.message || 'Could not download the processed schedule.');
  }

  const url = URL.createObjectURL(response.data);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'processed-schedule.pdf';
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}