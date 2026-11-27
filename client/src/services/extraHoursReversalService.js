import apiClient from './apiClient';

// Req 102: Coordinator / Administrator refunds a paid extra-hours charge or cancels
// an unpaid deferred charge for an eligible cancelled request.
export const getReversibleFinancialRecords = async () => {
  const { data } = await apiClient.get('/extra-hours-requests/reversals');
  return data.data.records;
};

export const requestFinancialReversal = async (id, reason) => {
  const { data } = await apiClient.post(`/extra-hours-requests/reversals/requests/${encodeURIComponent(id)}`, { reason });
  return data.data;
};

export const refundPaidExtraHoursCharge = async (id, reason = '') => {
  const { data } = await apiClient.post(
    `/extra-hours-requests/reversals/payments/${id}/refund`,
    { reason },
  );
  return data.data;
};

export const cancelUnpaidDeferredExtraHoursCharge = async (id, reason = '') => {
  const { data } = await apiClient.post(
    `/extra-hours-requests/reversals/deferred/${id}/cancel`,
    { reason },
  );
  return data.data;
};

export const createSampleReversibleCharges = async () => {
  const { data } = await apiClient.post('/extra-hours-requests/reversals/sample');
  return data.data.records;
};
