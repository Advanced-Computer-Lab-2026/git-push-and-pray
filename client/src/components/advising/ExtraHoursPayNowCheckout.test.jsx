import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import ExtraHoursPayNowCheckout from './ExtraHoursPayNowCheckout';
import { payApprovedExtraHoursNow } from '../../services/extraHoursPaymentNowService';
import { getAdvisorWalletBalanceAndTransactions } from '../../services/view_advisor_wallet_bal_trans';

vi.mock('../../services/extraHoursPaymentNowService', () => ({
  payApprovedExtraHoursNow: vi.fn(),
}));

vi.mock('../../services/view_advisor_wallet_bal_trans', () => ({
  getAdvisorWalletBalanceAndTransactions: vi.fn(),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const payNowRequest = (overrides = {}) => ({
  id: 'req-91',
  status: 'Awaiting Payment Choice',
  settlementOption: 'pay_now',
  settlementStatus: 'unsettled',
  totalHours: 2,
  totalCost: 2000,
  currency: 'EGP',
  ...overrides,
});

describe('ExtraHoursPayNowCheckout (Req 91)', () => {
  it('pays via student wallet when balance is sufficient and shows confirmation receipt', async () => {
    getAdvisorWalletBalanceAndTransactions.mockResolvedValue({ balance: 5000, currency: 'EGP' });
    payApprovedExtraHoursNow.mockResolvedValue({
      request: payNowRequest({ status: 'Paid', settlementStatus: 'paid' }),
      payment: {
        id: 'pay-1',
        method: 'wallet',
        amount: 2000,
        currency: 'EGP',
        transactionReference: 'WLT-TEST-001',
        walletBalanceAfter: 3000,
      },
      activation: { approvedCreditHourLimit: 20 },
    });

    const onRequestUpdated = vi.fn();
    render(<ExtraHoursPayNowCheckout request={payNowRequest()} onRequestUpdated={onRequestUpdated} />);

    expect(await screen.findByText(/Available balance: EGP\s*5,000/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /with Wallet/i }));

    await waitFor(() =>
      expect(payApprovedExtraHoursNow).toHaveBeenCalledWith('req-91', { method: 'wallet' }),
    );
    expect(await screen.findByTestId('ehpn-receipt')).toHaveTextContent('WLT-TEST-001');
    expect(onRequestUpdated).toHaveBeenCalled();
  });

  it('disables wallet submit and warns when wallet balance is insufficient (no split payment)', async () => {
    getAdvisorWalletBalanceAndTransactions.mockResolvedValue({ balance: 500, currency: 'EGP' });

    render(<ExtraHoursPayNowCheckout request={payNowRequest()} />);

    expect(await screen.findByTestId('ehpn-insufficient-wallet')).toHaveTextContent(
      'Split payments are not supported',
    );
    expect(screen.getByRole('button', { name: /with Wallet/i })).toBeDisabled();
  });

  it('pays via third-party sandbox gateway when selected', async () => {
    getAdvisorWalletBalanceAndTransactions.mockResolvedValue({ balance: 500, currency: 'EGP' });
    payApprovedExtraHoursNow.mockResolvedValue({
      request: payNowRequest({ status: 'Paid', settlementStatus: 'paid' }),
      payment: {
        id: 'pay-2',
        method: 'gateway',
        amount: 2000,
        currency: 'EGP',
        cardLast4: '4242',
        transactionReference: 'GTW-TEST-002',
      },
      activation: { approvedCreditHourLimit: 20 },
    });

    render(<ExtraHoursPayNowCheckout request={payNowRequest()} />);

    fireEvent.click(screen.getByLabelText(/Third-Party Payment Gateway/i));
    fireEvent.change(screen.getByLabelText(/Cardholder Name/i), { target: { value: 'Farida123 Nasser!' } });
    fireEvent.change(screen.getByLabelText(/Sandbox Card Number/i), { target: { value: '4111-abcd-1111-1111-424299' } });
    fireEvent.change(screen.getByLabelText(/^Expiry/i), { target: { value: '12/28abc' } });
    fireEvent.change(screen.getByLabelText(/^CVV$/i), { target: { value: '--i123ur' } });

    expect(screen.getByLabelText(/Cardholder Name/i)).toHaveValue('Farida Nasser');
    expect(screen.getByLabelText(/Sandbox Card Number/i)).toHaveValue('4111 1111 1111 4242');
    expect(screen.getByLabelText(/^Expiry/i)).toHaveValue('12/28');
    expect(screen.getByLabelText(/^CVV$/i)).toHaveValue('123');

    fireEvent.click(screen.getByRole('button', { name: /with Gateway/i }));

    await waitFor(() =>
      expect(payApprovedExtraHoursNow).toHaveBeenCalledWith('req-91', {
        method: 'gateway',
        gatewayDetails: {
          cardholderName: 'Farida Nasser',
          cardNumber: '4111 1111 1111 4242',
          expiry: '12/28',
          cvv: '123',
        },
      }),
    );
    expect(await screen.findByTestId('ehpn-receipt')).toHaveTextContent('GTW-TEST-002');
  });
});
