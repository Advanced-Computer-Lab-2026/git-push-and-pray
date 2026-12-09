import { apiClient } from './apiClient';

export async function proposeAutoSchedule(studentId, options = {}) {
  try {
    const { data } = await apiClient.post(
      `/auto-builder/${encodeURIComponent(studentId)}/propose`,
      options,
    );
    if (!data.success) throw new Error(data.message);
    return data.data;
  } catch (error) {
    throw new Error(error.response?.data?.message || error.message || 'Could not generate a schedule proposal.');
  }
}

export async function acceptAutoSchedule(studentId, proposalId) {
  try {
    const { data } = await apiClient.post(
      `/auto-builder/${encodeURIComponent(studentId)}/accept`,
      { proposalId },
    );
    if (!data.success) throw new Error(data.message);
    return data.data;
  } catch (error) {
    throw new Error(error.response?.data?.message || error.message || 'Could not accept the proposed schedule.');
  }
}
