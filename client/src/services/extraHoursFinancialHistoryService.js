import { apiClient } from './apiClient';

// Req 97: View extra-hours payment and deferred-charge history including each record's settlement option and status.
export async function getMyExtraHoursFinancialHistory() {
  const { data } = await apiClient.get('/extra-hours-requests/financial-history');
  return data.data.records;
}
