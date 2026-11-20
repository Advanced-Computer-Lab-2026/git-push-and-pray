import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import ExtraHoursPaymentChoicePanel from './ExtraHoursPaymentChoicePanel';
import { chooseExtraHoursPaymentOption } from '../../services/extraHoursPaymentChoiceService';

vi.mock('../../services/extraHoursPaymentChoiceService', () => ({
  chooseExtraHoursPaymentOption: vi.fn(),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const awaitingRequest = (overrides = {}) => ({
  id: 'req-1',
  status: 'Awaiting Payment Choice',
  settlementOption: null,
  settlementStatus: 'unsettled',
  totalCost: 2800,
  currency: 'EGP',
  ...overrides,
});

describe('ExtraHoursPaymentChoicePanel (Req 90)', () => {
  it('lets the student choose Pay Now or Add to Next University Installment and saves the choice', async () => {
    const updated = awaitingRequest({ settlementOption: 'pay_now' });
    chooseExtraHoursPaymentOption.mockResolvedValue(updated);
    const onRequestUpdated = vi.fn();

    render(<ExtraHoursPaymentChoicePanel request={awaitingRequest()} onRequestUpdated={onRequestUpdated} />);

    expect(screen.getByText('Pay Now')).toBeInTheDocument();
    expect(screen.getByText('Add to Next University Installment')).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText(/Pay Now/i));
    fireEvent.click(screen.getByRole('button', { name: /Save Payment Option/i }));

    await waitFor(() => expect(chooseExtraHoursPaymentOption).toHaveBeenCalledWith('req-1', 'pay_now'));
    expect(await screen.findByRole('status')).toHaveTextContent('Payment option saved: "Pay Now".');
    expect(onRequestUpdated).toHaveBeenCalledWith(updated);
  });

  it('shows a locked message when the request is already settled', () => {
    render(
      <ExtraHoursPaymentChoicePanel
        request={awaitingRequest({
          status: 'Deferred to Next Installment',
          settlementOption: 'next_installment',
          settlementStatus: 'deferred',
        })}
      />,
    );

    expect(screen.getByTestId('ehpc-locked')).toHaveTextContent('Deferred to Next Installment');
    expect(screen.queryByRole('button', { name: /Save Payment Option/i })).not.toBeInTheDocument();
  });

  it('shows an error alert if saving fails', async () => {
    chooseExtraHoursPaymentOption.mockRejectedValue({
      response: { data: { message: 'Cannot choose a payment option.' } },
    });

    render(<ExtraHoursPaymentChoicePanel request={awaitingRequest()} />);
    fireEvent.click(screen.getByLabelText(/Add to Next University Installment/i));
    fireEvent.click(screen.getByRole('button', { name: /Save Payment Option/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Cannot choose a payment option.');
  });
});
