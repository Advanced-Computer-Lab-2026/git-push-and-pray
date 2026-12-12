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

// Wording that asks the assistant to change what the page shows, not only to answer.
export const FILTER_REQUEST = /^(?:please\s+)?(?:filter|show(?:\s+me)?(?:\s+only)?|only|find|look\s+(?:for|up)|search(?:\s+for)?|list|narrow|focus\s+on)\b/i;
export const CLEAR_REQUEST = /^(?:please\s+)?(?:clear|reset|remove)\b.*\bfilters?\b/i;

export async function askAnalyticsQuestion(question) {
  if (CLEAR_REQUEST.test(question)) {
    window.dispatchEvent(new CustomEvent('analytics-filter-request', { detail: {} }));
    return { answer: 'Cleared the analytics filters.', source: 'page' };
  }
  const { data } = await apiClient.post('/assistant/analytics', { question, filters: activeAnalyticsFilters });
  if (FILTER_REQUEST.test(question) && data.data.filters) {
    window.dispatchEvent(new CustomEvent('analytics-filter-request', { detail: data.data.filters }));
  }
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
