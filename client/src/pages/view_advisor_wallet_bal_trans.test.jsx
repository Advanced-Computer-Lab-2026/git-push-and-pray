import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import ViewAdvisorWalletBalanceTransactions from './view_advisor_wallet_bal_trans';
import { getAdvisorWalletBalanceAndTransactions } from '../services/view_advisor_wallet_bal_trans';

vi.mock('../services/view_advisor_wallet_bal_trans', () => ({
  getAdvisorWalletBalanceAndTransactions: vi.fn(),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('ViewAdvisorWalletBalanceTransactions', () => {
  it('shows the balance and wallet transaction details without a navbar', async () => {
    getAdvisorWalletBalanceAndTransactions.mockResolvedValue({
      balance: 700,
      currency: 'EGP',
      transactions: [
        {
          id: 'transaction-1',
          type: 'refund_credit',
          amount: 200,
          currency: 'EGP',
          date: '2026-10-01T12:00:00.000Z',
          relatedRequest: 'REQ-123',
          relatedPayment: null,
          resultingBalance: 700,
        },
        {
          id: 'transaction-2',
          type: 'payment_debit',
          amount: 500,
          currency: 'EGP',
          date: '2026-09-30T12:00:00.000Z',
          relatedRequest: null,
          relatedPayment: 'PAY-456',
          resultingBalance: 500,
        },
      ],
    });

    render(<ViewAdvisorWalletBalanceTransactions />);

    expect(await screen.findByText('Refund credit')).toBeInTheDocument();
    expect(screen.getByLabelText('Wallet balance').querySelector('.wallet-balance__amount'))
      .toHaveTextContent(/700\.00/);
    expect(screen.getByText('Payment debit')).toBeInTheDocument();
    expect(screen.getByText('Request REQ-123')).toBeInTheDocument();
    expect(screen.getByText('Payment PAY-456')).toBeInTheDocument();
    expect(screen.getByText(/\+.*200\.00/)).toBeInTheDocument();
    expect(screen.getByText(/−.*500\.00/)).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Balance after' })).toBeInTheDocument();
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
  });

  it('shows an empty state when the wallet has no transactions', async () => {
    getAdvisorWalletBalanceAndTransactions.mockResolvedValue({
      balance: 0,
      currency: 'EGP',
      transactions: [],
    });

    render(<ViewAdvisorWalletBalanceTransactions />);

    expect(await screen.findByText('No transactions yet')).toBeInTheDocument();
    expect(screen.getByLabelText('Wallet balance').querySelector('.wallet-balance__amount'))
      .toHaveTextContent(/0\.00/);
  });

  it('shows a retryable error when the wallet request fails', async () => {
    getAdvisorWalletBalanceAndTransactions.mockRejectedValue(new Error('Request failed'));

    render(<ViewAdvisorWalletBalanceTransactions />);

    expect(await screen.findByRole('alert')).toHaveTextContent('We could not load your wallet.');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });
});
