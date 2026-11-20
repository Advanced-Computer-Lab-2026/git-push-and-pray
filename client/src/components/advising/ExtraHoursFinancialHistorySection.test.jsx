import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import ExtraHoursFinancialHistorySection from './ExtraHoursFinancialHistorySection';
import { getMyExtraHoursFinancialHistory } from '../../services/extraHoursFinancialHistoryService';

vi.mock('../../services/extraHoursFinancialHistoryService', () => ({
  getMyExtraHoursFinancialHistory: vi.fn(),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('ExtraHoursFinancialHistorySection (Req 97)', () => {
  it('renders payment and deferred-charge history records with settlement option and status', async () => {
    getMyExtraHoursFinancialHistory.mockResolvedValue([
      {
        id: 'rec-1',
        recordType: 'payment',
        reference: 'WLT-RCPT-SEED94',
        courses: [{ code: 'MNGT 601', name: 'Introduction to Management', creditHours: 2 }],
        termLabel: 'Spring 2026/2027',
        settlementOption: 'pay_now',
        settlementOptionLabel: 'Pay Now',
        channelLabel: 'Student Wallet',
        amount: 1600,
        currency: 'EGP',
        status: 'Paid',
        date: '2026-11-02T10:00:00.000Z',
      },
      {
        id: 'rec-2',
        recordType: 'deferred_charge',
        reference: 'DEF-CONF-SEED94',
        courses: [{ code: 'AS 102', name: 'Academic Skills', creditHours: 2 }],
        termLabel: 'Spring 2026/2027',
        settlementOption: 'next_installment',
        settlementOptionLabel: 'Add to Next University Installment',
        channelLabel: 'Next University Installment (Spring 2026/2027)',
        amount: 3200,
        currency: 'EGP',
        status: 'Deferred to Next Installment',
        date: '2026-10-22T10:00:00.000Z',
      },
    ]);

    render(<ExtraHoursFinancialHistorySection />);

    expect(await screen.findByText('WLT-RCPT-SEED94')).toBeInTheDocument();
    expect(screen.getByText('DEF-CONF-SEED94')).toBeInTheDocument();
    expect(screen.getByTestId('ehfh-option-WLT-RCPT-SEED94')).toHaveTextContent('Pay Now');
    expect(screen.getByTestId('ehfh-status-WLT-RCPT-SEED94')).toHaveTextContent('Paid');
    expect(screen.getByTestId('ehfh-option-DEF-CONF-SEED94')).toHaveTextContent(
      'Add to Next University Installment',
    );
    expect(screen.getByTestId('ehfh-status-DEF-CONF-SEED94')).toHaveTextContent(
      'Deferred to Next Installment',
    );
  });

  it('shows an empty state when no records exist', async () => {
    getMyExtraHoursFinancialHistory.mockResolvedValue([]);
    render(<ExtraHoursFinancialHistorySection />);
    expect(
      await screen.findByText(/No extra-hours payments or deferred charges have been recorded yet/i),
    ).toBeInTheDocument();
  });
});
