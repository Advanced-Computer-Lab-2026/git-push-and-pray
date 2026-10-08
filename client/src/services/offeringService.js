import { apiClient } from './apiClient';

const administratorRequestConfig = import.meta.env.DEV
  ? { headers: { 'x-role': 'administrator' } }
  : {};

export const offeringService = {
  async getFormOptions() {
    const response = await apiClient.get('/offerings/form-options', administratorRequestConfig);
    return response.data.data;
  },

  async getOfferings(params = {}) {
    const response = await apiClient.get('/offerings', {
      ...administratorRequestConfig,
      params,
    });
    return response.data.data;
  },

  async getOfferingById(id) {
    const response = await apiClient.get(`/offerings/${id}`, administratorRequestConfig);
    return response.data.data;
  },

  async updateOffering(id, payload) {
    const response = await apiClient.put(`/offerings/${id}`, payload, administratorRequestConfig);
    return response.data.data;
  },

  async updateSlot(offeringId, slotId, payload) {
    const response = await apiClient.put(
      `/offerings/${offeringId}/slots/${slotId}`,
      payload,
      administratorRequestConfig,
    );
    return response.data.data;
  },
};
