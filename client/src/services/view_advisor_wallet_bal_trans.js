import { apiClient } from './apiClient';

export async function getAdvisorWalletBalanceAndTransactions() {
  const { data } = await apiClient.get('/advisor-wallet');
  return data.data;
}
