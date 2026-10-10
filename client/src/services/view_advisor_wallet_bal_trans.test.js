import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from './apiClient';
import { getAdvisorWalletBalanceAndTransactions } from './view_advisor_wallet_bal_trans';

vi.mock('./apiClient', () => ({
  apiClient: {
    get: vi.fn(),
  },
}));

afterEach(() => {
  vi.clearAllMocks();
});

describe('getAdvisorWalletBalanceAndTransactions', () => {
  it('fetches and returns the wallet balance and transaction history', async () => {
    const wallet = { balance: 700, currency: 'EGP', transactions: [] };
    apiClient.get.mockResolvedValue({ data: { success: true, data: wallet } });

    await expect(getAdvisorWalletBalanceAndTransactions()).resolves.toEqual(wallet);
    expect(apiClient.get).toHaveBeenCalledWith('/view_advisor_wallet_bal_trans');
  });
});
