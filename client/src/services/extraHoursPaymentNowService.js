import { apiClient } from './apiClient';

// Req 91: Pay an approved extra-hours request now using the student's wallet or the sandbox payment gateway.
export async function payApprovedExtraHoursNow(requestId, payload) {
  const { data } = await apiClient.post(
    `/extra-hours-requests/approved/${encodeURIComponent(requestId)}/pay-now`,
    payload,
  );
  return data.data;
}
