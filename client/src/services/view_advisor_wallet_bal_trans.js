import { apiClient } from './apiClient';

export async function getAdvisorWalletBalanceAndTransactions() {
  const { data } = await apiClient.get('/view_advisor_wallet_bal_trans');
  return data.data;
}
