import { apiClient } from './apiClient';

// Req 93: List gateway payment attempts, record a failed/cancelled attempt, or retry a failed/cancelled third-party gateway payment.
export async function getGatewayPaymentAttempts(requestId) {
  const { data } = await apiClient.get(
    `/extra-hours-requests/approved/${encodeURIComponent(requestId)}/gateway-payments`,
  );
  return data.data.payments;
}

export async function recordGatewayPaymentAttempt(requestId, payload) {
  const { data } = await apiClient.post(
    `/extra-hours-requests/approved/${encodeURIComponent(requestId)}/gateway-payments/attempt`,
    payload,
  );
  return data.data;
}

export async function retryGatewayPaymentAttempt(requestId, payload) {
  const { data } = await apiClient.post(
    `/extra-hours-requests/approved/${encodeURIComponent(requestId)}/gateway-payments/retry`,
    payload,
  );
  return data.data;
}
