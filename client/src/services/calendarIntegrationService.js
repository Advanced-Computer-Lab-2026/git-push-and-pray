import { apiClient } from './apiClient';

export const calendarIntegrationService = {
  async getConnections() {
    const response = await apiClient.get('/calendar-integrations/me');
    return response.data.data;
  },

  async connect(provider) {
    const response = await apiClient.get(`/calendar-integrations/providers/${provider}/connect`);
    return response.data.data;
  },

  async sync(provider) {
    const response = await apiClient.post(`/calendar-integrations/providers/${provider}/sync`);
    return response.data.data;
  },
};
