import { apiClient } from './apiClient';

export async function listMyExitExamRequests() {
  const { data } = await apiClient.get('/my-exit-exam-requests');
  return data.data.requests;
}
