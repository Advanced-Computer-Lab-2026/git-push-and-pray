import { apiClient } from './apiClient';
import { CLEAR_REQUEST, FILTER_REQUEST } from './analyticsService';

let activeRiskFilters = {};

export function setActiveRiskFilters(filters) {
  activeRiskFilters = filters;
}

export async function askRiskQuestion(question, lastStudent) {
  const followup = lastStudent && /\b(their|they|them|his|her|that student|this student)\b/i.test(question);
  if (CLEAR_REQUEST.test(question)) {
    window.dispatchEvent(new CustomEvent('risk-filter-request', { detail: {} }));
    return { reply: 'Cleared the Risk Radar filters.' };
  }
  const filters = followup && !activeRiskFilters.search ? { ...activeRiskFilters, search: lastStudent } : activeRiskFilters;
  const { data } = await apiClient.post('/assistant/risk', { question, filters });
  const onRadar = typeof window !== 'undefined' && window.location.pathname === '/risk-radar';
  // Filter wording, or a question about one student while on the radar, narrows the page to match.
  if (data.data.filters && (FILTER_REQUEST.test(question) || (onRadar && data.data.studentId))) {
    window.dispatchEvent(new CustomEvent('risk-filter-request', { detail: data.data.filters }));
  }
  return data.data;
}

export async function getRiskList(params = {}) {
  try {
    const cleanParams = Object.fromEntries(
      Object.entries(params).filter(([, v]) => v !== '' && v !== null && v !== undefined),
    );
    const { data } = await apiClient.get('/risk', { params: cleanParams });
    if (!data.success) throw new Error(data.message);
    return data.data;
  } catch (error) {
    throw new Error(error.response?.data?.message || error.message || 'Could not load Risk Radar list.');
  }
}

export async function getRiskSummary(params = {}) {
  try {
    const cleanParams = Object.fromEntries(
      Object.entries(params).filter(([, v]) => v !== '' && v !== null && v !== undefined),
    );
    const { data } = await apiClient.get('/risk/summary', { params: cleanParams });
    if (!data.success) throw new Error(data.message);
    return data.data;
  } catch (error) {
    throw new Error(error.response?.data?.message || error.message || 'Could not load Risk Radar summary.');
  }
}

export async function getStudentRiskDetail(studentId) {
  try {
    const { data } = await apiClient.get(`/risk/${encodeURIComponent(studentId)}`);
    if (!data.success) throw new Error(data.message);
    return data.data;
  } catch (error) {
    throw new Error(error.response?.data?.message || error.message || 'Could not load student risk details.');
  }
}

export async function submitRiskReview(studentId, payload) {
  try {
    const { data } = await apiClient.post(`/risk/${encodeURIComponent(studentId)}/review`, payload);
    if (!data.success) throw new Error(data.message);
    return data.data;
  } catch (error) {
    throw new Error(error.response?.data?.message || error.message || 'Could not save risk review.');
  }
}
