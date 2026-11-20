import apiClient from './apiClient';

// Req 96: Advisor withdraws an extra-hours request before Coordinator approval.
export const getAdvisorExtraHoursRequests = async () => {
  const { data } = await apiClient.get('/extra-hours-requests/advisor');
  return data.data.requests;
};

export const withdrawExtraHoursRequest = async (id) => {
  const { data } = await apiClient.post(`/extra-hours-requests/${id}/withdraw`);
  return data.data.request;
};

export const createSamplePendingExtraHoursRequest = async () => {
  const { data } = await apiClient.post('/extra-hours-requests/advisor/sample-pending');
  return data.data.request;
};
