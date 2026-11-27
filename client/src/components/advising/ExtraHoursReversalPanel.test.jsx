import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import ExtraHoursReversalPanel from './ExtraHoursReversalPanel';
import {
  cancelUnpaidDeferredExtraHoursCharge,
  getReversibleFinancialRecords,
  refundPaidExtraHoursCharge,
} from '../../services/extraHoursReversalService';

vi.mock('../../services/extraHoursReversalService', () => ({
  getReversibleFinancialRecords: vi.fn(),
  refundPaidExtraHoursCharge: vi.fn(),
  cancelUnpaidDeferredExtraHoursCharge: vi.fn(),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const SAMPLE_RECORDS = [
  {
    id: 'pay-1',
    recordType: 'payment',
    requestId: 'req-paid',
    student: { fullName: 'Farida Nasser', studentId: '49-10010' },
    courses: [{ code: 'CSEN 602', name: 'Operating Systems', creditHours: 2 }],
    totalHours: 2,
    amount: 1600,
    currency: 'EGP',
    settlementOption: 'pay_now',
    settlementOptionLabel: 'Pay Now (Wallet)',
    reference: 'WLT-PAID-100',
    status: 'Paid',
    reversalRequest: { status: 'Pending', reason: 'Course dropped before registration closed.' },
    canRefund: true,
    canCancelDeferred: false,
    ineligibleReason: null,
    reversalHistory: [],
  },
  {
    id: 'def-1',
    recordType: 'deferred_charge',
    requestId: 'req-deferred',
    student: { fullName: 'Hassan Mahmoud', studentId: '46-10007' },
    courses: [{ code: 'DMET 501', name: 'Media Engineering', creditHours: 2 }],
    totalHours: 2,
    amount: 1600,
    currency: 'EGP',
    settlementOption: 'next_installment',
    settlementOptionLabel: 'Deferred (Next University Installment)',
    reference: 'DEF-OUT-200',
    status: 'Deferred to Next Installment',
    canRefund: false,
    canCancelDeferred: true,
    ineligibleReason: null,
    reversalHistory: [],
  },
];

describe('ExtraHoursReversalPanel (Req 102)', () => {
  it('refunds a paid charge to the student wallet, revokes hours/courses, and prevents refunding twice', async () => {
    getReversibleFinancialRecords
      .mockResolvedValueOnce(SAMPLE_RECORDS)
      .mockResolvedValueOnce([
        {
          ...SAMPLE_RECORDS[0],
          status: 'Refunded',
          canRefund: false,
          ineligibleReason:
            'Paid charge has already been refunded to the student wallet and cannot be refunded twice.',
          reversalHistory: [
            {
              action: 'refund_paid_charge',
              reference: 'WLT-PAID-100',
              amount: 1600,
              walletCredited: true,
              revokedHours: 2,
              revokedCourses: ['CSEN 602'],
              reversedAt: '2026-10-12T10:00:00.000Z',
            },
          ],
        },
        SAMPLE_RECORDS[1],
      ]);

    refundPaidExtraHoursCharge.mockResolvedValue({
      action: 'refund_paid_charge',
      walletCredit: { creditedAmount: 1600, resultingBalance: 4600 },
      revocation: { revokedHours: 2, revokedCourses: ['CSEN 602'] },
    });

    render(<ExtraHoursReversalPanel />);

    const refundBtn = await screen.findByTestId('ehrp-refund-btn-pay-1');
    expect(screen.getByText('Course dropped before registration closed.')).toBeInTheDocument();
    fireEvent.click(refundBtn);
    fireEvent.click(screen.getByRole('button', { name: 'Confirm refund' }));

    await waitFor(() => {
      expect(refundPaidExtraHoursCharge).toHaveBeenCalledWith(
        'pay-1',
        'Refunded paid extra-hours charge for cancelled request.',
      );
    });

    expect(await screen.findByTestId('ehrp-status-pay-1')).toHaveTextContent('Refunded');
    expect(screen.getByTestId('ehrp-disabled-btn-pay-1')).toBeDisabled();
    expect(screen.getByTestId('ehrp-reason-pay-1')).toHaveTextContent('cannot be refunded twice');
    expect(screen.getByTestId('ehrp-history-pay-1')).toHaveTextContent('Refunded to Wallet');
  });

  it('cancels an unpaid deferred charge without crediting wallet and revokes hours/courses', async () => {
    getReversibleFinancialRecords
      .mockResolvedValueOnce(SAMPLE_RECORDS)
      .mockResolvedValueOnce([
        SAMPLE_RECORDS[0],
        {
          ...SAMPLE_RECORDS[1],
          status: 'Cancelled',
          canCancelDeferred: false,
          ineligibleReason:
            'Unpaid deferred charge has already been cancelled and removed from the next installment.',
          reversalHistory: [
            {
              action: 'cancel_deferred_charge',
              reference: 'DEF-OUT-200',
              amount: 1600,
              walletCredited: false,
              revokedHours: 2,
              revokedCourses: ['DMET 501'],
              reversedAt: '2026-10-12T11:00:00.000Z',
            },
          ],
        },
      ]);

    cancelUnpaidDeferredExtraHoursCharge.mockResolvedValue({
      action: 'cancel_deferred_charge',
      walletCredit: null,
      revocation: { revokedHours: 2, revokedCourses: ['DMET 501'] },
    });

    render(<ExtraHoursReversalPanel />);

    const cancelBtn = await screen.findByTestId('ehrp-cancel-btn-def-1');
    fireEvent.click(cancelBtn);
    fireEvent.click(screen.getByRole('button', { name: 'Confirm cancellation' }));

    await waitFor(() => {
      expect(cancelUnpaidDeferredExtraHoursCharge).toHaveBeenCalledWith(
        'def-1',
        'Cancelled unpaid deferred charge from next installment.',
      );
    });

    expect(await screen.findByTestId('ehrp-status-def-1')).toHaveTextContent('Cancelled');
    expect(screen.getByTestId('ehrp-history-def-1')).toHaveTextContent(
      'Removed from Next Installment (No Wallet Credit)',
    );
  });
});
