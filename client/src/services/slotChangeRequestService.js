import { apiClient } from './apiClient';

export async function getSlotChangeRequests(filters = {}) {
  const params = Object.fromEntries(
    Object.entries(filters)
      .filter(([, value]) => typeof value === 'string' && value.trim())
      .map(([key, value]) => [key, value.trim()]),
  );
  const { data } = await apiClient.get('/slot-change-requests', { params });
  return data;
}

export async function getSlotChangeRequestDetails(requestId) {
  const { data } = await apiClient.get(`/slot-change-requests/${encodeURIComponent(requestId)}`);
  return data;
}

export async function getSlotAlternatives(requestId) {
  const { data } = await apiClient.get(`/slot-change-requests/${encodeURIComponent(requestId)}/alternatives`);
  return data;
}
