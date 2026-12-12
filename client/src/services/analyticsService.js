import { apiClient } from './apiClient';

function cleanParams(params = {}) {
  return Object.fromEntries(
    Object.entries(params || {})
      .filter(([, value]) => value !== undefined && value !== null && String(value).trim() !== '')
      .map(([key, value]) => [key, String(value).trim()]),
  );
}

let activeAnalyticsFilters = {};

export function setActiveAnalyticsFilters(params) {
  activeAnalyticsFilters = cleanParams(params);
}

function filenameFromResponse(response, view) {
  const header = response.headers?.['content-disposition'] || '';
  return /filename="?([^";]+)"?/i.exec(header)?.[1] ||
    `analytics-${view}-${new Date().toISOString().slice(0, 10)}.csv`;
}

export async function getAnalyticsSummary(params = {}) {
  const { data } = await apiClient.get('/analytics/summary', { params: cleanParams(params) });
  return data.data;
}

export async function getAnalyticsUtilization(params = {}) {
  const { data } = await apiClient.get('/analytics/utilization', { params: cleanParams(params) });
  return data.data;
}

export async function getAnalyticsFillRates(params = {}) {
  const { data } = await apiClient.get('/analytics/fill-rates', { params: cleanParams(params) });
  return data.data;
}

export async function getAnalyticsDemandSupply(params = {}) {
  const { data } = await apiClient.get('/analytics/demand-supply', { params: cleanParams(params) });
  return data.data;
}

export async function getAnalyticsHotspots(params = {}) {
  const { data } = await apiClient.get('/analytics/hotspots', { params: cleanParams(params) });
  return data.data;
}

export async function getAnalyticsRecommendations(params = {}) {
  const { data } = await apiClient.get('/analytics/recommendations', { params: cleanParams(params) });
  return data.data;
}

export async function askAnalyticsQuestion(question) {
  const { data } = await apiClient.post('/assistant/analytics', { question, filters: activeAnalyticsFilters });
  return data.data;
}

export async function downloadAnalyticsCsv(params = {}, view = 'fill-rates') {
  const response = await apiClient.get('/analytics/export', {
    params: cleanParams({ ...params, view }),
    responseType: 'blob',
  });
  if (!(response.data instanceof Blob)) {
    throw new Error('The server did not return a CSV file.');
  }
  const filename = filenameFromResponse(response, view);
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
