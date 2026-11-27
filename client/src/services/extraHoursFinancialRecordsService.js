import { apiClient } from './apiClient';

export async function getExtraHoursFinancialRecords() {
  const { data } = await apiClient.get('/extra-hours-requests/financial-records');
  return data.data.records;
}

function filenameFromResponse(response) {
  const contentDisposition = response.headers?.['content-disposition'] || '';
  return /filename="?([^";]+)"?/i.exec(contentDisposition)?.[1] ||
    `extra-hours-financial-records-${new Date().toISOString().slice(0, 10)}.csv`;
}

function exportParams(filters) {
  const values = typeof filters === 'string' ? { search: filters } : filters;
  return Object.fromEntries(
    Object.entries(values || {})
      .filter(([, value]) => typeof value === 'string' && value.trim())
      .map(([key, value]) => [key, value.trim()]),
  );
}

export async function downloadExtraHoursFinancialRecords(filters = {}) {
  let response;
  try {
    response = await apiClient.get('/extra-hours-requests/financial-records/export', {
      params: exportParams(filters),
      responseType: 'blob',
    });
  } catch (error) {
    let message = error.response?.data?.message;
    const responseData = error.response?.data;
    if (typeof Blob !== 'undefined' && responseData instanceof Blob) {
      try {
        const body = JSON.parse(await responseData.text());
        message = body.message || message;
      } catch {
        message = message || error.message;
      }
    }
    throw new Error(message || error.message || 'Could not export extra-hours financial records.');
  }

  if (!(response.data instanceof Blob)) {
    throw new Error('The server did not return a CSV file.');
  }

  const filename = filenameFromResponse(response);
  const url = URL.createObjectURL(response.data);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  try {
    link.click();
  } finally {
    link.remove();
    URL.revokeObjectURL(url);
  }
  return filename;
}
