import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import ExtraHoursDeferredInstallmentConfirm from './ExtraHoursDeferredInstallmentConfirm';
import { confirmExtraHoursNextInstallment } from '../../services/extraHoursDeferredInstallmentService';

vi.mock('../../services/extraHoursDeferredInstallmentService', () => ({
  confirmExtraHoursNextInstallment: vi.fn(),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const installmentRequest = (overrides = {}) => ({
  id: 'req-92',
  term: { label: 'Spring 2026/2027' },
  status: 'Awaiting Payment Choice',
  settlementOption: 'next_installment',
  settlementStatus: 'unsettled',
  totalHours: 3,
  totalCost: 2400,
  currency: 'EGP',
  ...overrides,
});

describe('ExtraHoursDeferredInstallmentConfirm (Req 92)', () => {
  it('requires checking the confirmation box and then confirms adding the amount to the next installment', async () => {
    confirmExtraHoursNextInstallment.mockResolvedValue({
      request: installmentRequest({ status: 'Deferred to Next Installment', settlementStatus: 'deferred' }),
      deferredCharge: {
        id: 'def-1',
        installmentLabel: 'Next University Installment (Spring 2026/2027)',
        amountDue: 2400,
        currency: 'EGP',
        deferredChargeReference: 'DEF-TEST-001',
        confirmedAt: '2026-10-10T10:00:00.000Z',
      },
      activation: { approvedCreditHourLimit: 21 },
    });

    const onRequestUpdated = vi.fn();
    render(
      <ExtraHoursDeferredInstallmentConfirm
        request={installmentRequest()}
        onRequestUpdated={onRequestUpdated}
      />,
    );

    const submitBtn = screen.getByRole('button', { name: /Confirm & Add/i });
    expect(submitBtn).toBeDisabled();

    fireEvent.click(screen.getByRole('checkbox'));
    expect(submitBtn).toBeEnabled();

    fireEvent.click(submitBtn);

    await waitFor(() => expect(confirmExtraHoursNextInstallment).toHaveBeenCalledWith('req-92'));
    expect(await screen.findByTestId('ehdi-confirmation')).toHaveTextContent('DEF-TEST-001');
    expect(screen.getByTestId('ehdi-confirmation')).toHaveTextContent('Deferred-Payment Confirmation');
    expect(onRequestUpdated).toHaveBeenCalled();
  });

  it('does not render when settlementOption is pay_now', () => {
    render(<ExtraHoursDeferredInstallmentConfirm request={installmentRequest({ settlementOption: 'pay_now' })} />);
    expect(screen.queryByTestId('ehdi-confirm-panel')).not.toBeInTheDocument();
  });

  it('shows an error alert if confirmation fails', async () => {
    confirmExtraHoursNextInstallment.mockRejectedValue({
      response: { data: { message: 'Could not defer request.' } },
    });

    render(<ExtraHoursDeferredInstallmentConfirm request={installmentRequest()} />);
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: /Confirm & Add/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not defer request.');
  });
});
