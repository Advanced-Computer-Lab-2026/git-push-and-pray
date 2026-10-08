import { apiClient } from './apiClient';

export const termService = {
  async getTerms(params = {}) {
    const response = await apiClient.get('/terms', { params });
    return response.data;
  },

  async getTermById(id) {
    const response = await apiClient.get(`/terms/${id}`);
    return response.data;
  },

  async createTerm(termData) {
    const response = await apiClient.post('/terms', termData);
    return response.data;
  },

  async updateTerm(id, termData) {
    const response = await apiClient.put(`/terms/${id}`, termData);
    return response.data;
  },

  async deleteTerm(id) {
    const response = await apiClient.delete(`/terms/${id}`);
    return response.data;
  },
};
