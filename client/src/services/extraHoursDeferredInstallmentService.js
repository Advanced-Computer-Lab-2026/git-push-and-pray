import { apiClient } from './apiClient';

// Req 92: Confirm that the approved extra-hours amount will be added to the student's next university installment.
export async function confirmExtraHoursNextInstallment(requestId) {
  const { data } = await apiClient.post(
    `/extra-hours-requests/approved/${encodeURIComponent(requestId)}/confirm-installment`,
    { confirmed: true },
  );
  return data.data;
}
