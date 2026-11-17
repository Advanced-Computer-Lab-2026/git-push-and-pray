import { apiClient } from './apiClient';

export async function getMyAcceptedGraduationPlan() {
  const { data } = await apiClient.get('/my-graduation-plan/accepted');
  return data.data.plan;
}

export async function listSubmittedGraduationPlans(search = '') {
  const params = search.trim() ? { search: search.trim() } : {};
  const { data } = await apiClient.get('/graduation-plans', { params });
  return data;
}

export async function acceptGraduationPlan(planId, responseNote) {
  const { data } = await apiClient.post(`/graduation-plans/${encodeURIComponent(planId)}/accept`, {
    responseNote,
  });
  return data;
}

export async function rejectGraduationPlan(planId, responseNote) {
  const { data } = await apiClient.post(`/graduation-plans/${encodeURIComponent(planId)}/reject`, {
    responseNote,
  });
  return data;
}
