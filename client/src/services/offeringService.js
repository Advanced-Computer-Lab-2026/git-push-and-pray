import { apiClient } from './apiClient';

// Requests carry the signed-in user's session token (apiClient); the server checks the role.
const administratorRequestConfig = {};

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

  async deleteOffering(id) {
    const response = await apiClient.delete(`/offerings/${id}`, administratorRequestConfig);
    return response.data.data;
  },

  async createOffering(data) {
    const response = await apiClient.post('/offerings', data, administratorRequestConfig);
    return response.data.data;
  },

  async duplicateOfferings(data) {
    const response = await apiClient.post(
      '/offerings/duplicate',
      data,
      administratorRequestConfig,
    );
    return response.data.data;
  },

  async setOfferingPublished(id, published) {
    const response = await apiClient.patch(
      `/offerings/${id}/publication`,
      { published },
      administratorRequestConfig,
    );
    return response.data.data;
  },

  async deleteSlot(offeringId, slotId) {
    const response = await apiClient.delete(
      `/offerings/${offeringId}/slots/${slotId}`,
      administratorRequestConfig,
    );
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
