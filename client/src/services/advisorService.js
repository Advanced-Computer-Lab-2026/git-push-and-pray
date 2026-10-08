import { apiClient } from './apiClient';

export const GUC_EMAIL_REGEX = /^[a-z0-9._+-]+@(?:[a-z0-9-]+\.)*guc\.edu\.eg$/i;

export const isGucEmail = (email) => GUC_EMAIL_REGEX.test(String(email || '').trim());

export async function lookupAdvisorByEmail(email) {
  const { data } = await apiClient.get('/advisors/lookup', { params: { email: email.trim().toLowerCase() } });
  return data;
}

export async function addAdvisor(email) {
  const { data } = await apiClient.post('/advisors', { email: email.trim().toLowerCase() });
  return data;
}
