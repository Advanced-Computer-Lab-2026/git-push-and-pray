import { apiClient } from './apiClient';

const administratorRequestConfig = import.meta.env.DEV
  ? { headers: { 'x-role': 'administrator' } }
  : {};

export const offeringService = {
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
};
