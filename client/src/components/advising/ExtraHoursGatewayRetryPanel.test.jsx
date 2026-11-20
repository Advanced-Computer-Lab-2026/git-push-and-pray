import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import ExtraHoursGatewayRetryPanel from './ExtraHoursGatewayRetryPanel';
import {
  getGatewayPaymentAttempts,
  recordGatewayPaymentAttempt,
  retryGatewayPaymentAttempt,
} from '../../services/extraHoursGatewayRetryService';

vi.mock('../../services/extraHoursGatewayRetryService', () => ({
  getGatewayPaymentAttempts: vi.fn(),
  recordGatewayPaymentAttempt: vi.fn(),
  retryGatewayPaymentAttempt: vi.fn(),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const awaitingRequest = (overrides = {}) => ({
  id: 'req-93',
  status: 'Awaiting Payment Choice',
  settlementOption: 'pay_now',
  settlementStatus: 'unsettled',
  totalHours: 2,
  totalCost: 2000,
  currency: 'EGP',
  ...overrides,
});

describe('ExtraHoursGatewayRetryPanel (Req 93)', () => {
  it('displays failed or cancelled gateway payment attempts and lets the student retry with valid card details', async () => {
    getGatewayPaymentAttempts.mockResolvedValue([
      {
        id: 'att-1',
        status: 'failed',
        amount: 2000,
        currency: 'EGP',
        transactionReference: 'GTW-FAIL-001',
        cardLast4: '1111',
        paidAt: '2026-10-08T12:00:00.000Z',
      },
    ]);

    retryGatewayPaymentAttempt.mockResolvedValue({
      request: awaitingRequest({ status: 'Paid', settlementStatus: 'paid' }),
      retriedFromPaymentId: 'att-1',
      retriedFromStatus: 'failed',
      payment: {
        id: 'att-2',
        status: 'paid',
        amount: 2000,
        currency: 'EGP',
        cardLast4: '4242',
        transactionReference: 'GTW-PAID-002',
      },
      activation: { approvedCreditHourLimit: 20 },
    });

    const onRequestUpdated = vi.fn();
    render(<ExtraHoursGatewayRetryPanel request={awaitingRequest()} onRequestUpdated={onRequestUpdated} />);

    expect(await screen.findByText('GTW-FAIL-001')).toBeInTheDocument();
    expect(screen.getByText('Failed')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Cardholder Name/i), { target: { value: 'Hassan Mahmoud' } });
    fireEvent.change(screen.getByLabelText(/Sandbox Card Number/i), { target: { value: '4111111111114242' } });
    fireEvent.change(screen.getByLabelText(/^Expiry/i), { target: { value: '12/28' } });
    fireEvent.change(screen.getByLabelText(/^CVV$/i), { target: { value: '123' } });

    fireEvent.click(screen.getByRole('button', { name: /Retry Gateway Payment/i }));

    await waitFor(() =>
      expect(retryGatewayPaymentAttempt).toHaveBeenCalledWith('req-93', {
        paymentId: 'att-1',
        gatewayDetails: {
          cardholderName: 'Hassan Mahmoud',
          cardNumber: '4111 1111 1111 4242',
          expiry: '12/28',
          cvv: '123',
        },
      }),
    );

    expect(await screen.findByTestId('ehgr-retry-success')).toHaveTextContent('GTW-PAID-002');
    expect(onRequestUpdated).toHaveBeenCalled();
  });

  it('lets the student simulate a cancelled gateway attempt and then selects it for retry', async () => {
    getGatewayPaymentAttempts.mockResolvedValue([]);
    recordGatewayPaymentAttempt.mockResolvedValue({
      request: awaitingRequest(),
      attempt: {
        id: 'att-can-1',
        status: 'cancelled',
        amount: 2000,
        currency: 'EGP',
        transactionReference: 'GTW-CAN-001',
        cardLast4: null,
        paidAt: '2026-10-09T12:00:00.000Z',
      },
    });

    render(<ExtraHoursGatewayRetryPanel request={awaitingRequest()} />);
    await screen.findByText(/No failed or cancelled/i);

    fireEvent.click(screen.getByRole('button', { name: /Simulate Cancelled Gateway Attempt/i }));

    expect(await screen.findByText('GTW-CAN-001')).toBeInTheDocument();
    expect(screen.getByTestId('ehgr-retry-form')).toBeInTheDocument();
  });
});
