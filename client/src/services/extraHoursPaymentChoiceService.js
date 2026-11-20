import { apiClient } from './apiClient';

// Req 90: choose to pay an approved extra-hours request now or add its amount to the next university installment.
export async function chooseExtraHoursPaymentOption(requestId, settlementOption) {
  const { data } = await apiClient.patch(
    `/extra-hours-requests/approved/${encodeURIComponent(requestId)}/payment-choice`,
    { settlementOption },
  );
  return data.data.request;
}
