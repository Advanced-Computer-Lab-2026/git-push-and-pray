import { apiClient } from './apiClient';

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
