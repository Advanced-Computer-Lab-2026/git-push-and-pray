import { apiClient } from './apiClient';

export const offeringService = {
  async getFormOptions() {
    const response = await apiClient.get('/offerings/form-options');
    return response.data.data;
  },

  async getOfferings(params = {}) {
    const response = await apiClient.get('/offerings', { params });
    return response.data.data;
  },

  async getOfferingById(id) {
    const response = await apiClient.get(`/offerings/${id}`);
    return response.data.data;
  },

  async createOffering(payload) {
    const response = await apiClient.post('/offerings', payload);
    return response.data.data;
  },
};
