import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter } from 'react-router-dom';
import ExtraHoursHubPage from './ExtraHoursHubPage';
import { getExtraHoursRecords } from '../services/extraHoursRecordService';
import { downloadExtraHoursFinancialRecords } from '../services/extraHoursFinancialRecordsService';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: { role: 'administrator' } }),
}));

vi.mock('../services/extraHoursRecordService', () => ({
  getExtraHoursRecords: vi.fn(),
}));

vi.mock('../services/extraHoursFinancialRecordsService', () => ({
  downloadExtraHoursFinancialRecords: vi.fn(),
}));

vi.mock('../components/advising/ExtraHoursReversalPanel', () => ({
  default: () => null,
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('ExtraHoursHubPage financial records export', () => {
  it('shows filtered records and exports them from the Records tab', async () => {
    getExtraHoursRecords.mockImplementation((filters) =>
      Promise.resolve(
        filters.status === 'Paid' && filters.q === '58-60001'
          ? [{
            student: { fullName: 'Matched Student', studentId: '58-60001' },
            request: 'matched-request',
            amount: 1600,
            currency: 'EGP',
            settlementOption: 'pay_now',
            reference: 'MATCHED-REF',
            date: '2026-10-12T10:00:00.000Z',
            status: 'Paid',
          }]
          : [{
            student: { fullName: 'Other Student', studentId: '58-60002' },
            request: 'other-request',
            amount: 2400,
            currency: 'EGP',
            settlementOption: 'next_installment',
            reference: 'OTHER-REF',
            date: '2026-10-11T10:00:00.000Z',
            status: 'Deferred to Next Installment',
          }],
      ),
    );
    downloadExtraHoursFinancialRecords.mockResolvedValue('filtered-records.csv');

    render(
      <MemoryRouter>
        <ExtraHoursHubPage />
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByRole('searchbox', { name: 'Search records' }), {
      target: { value: '58-60001' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2026-10-01' } });
    fireEvent.change(screen.getByLabelText('To'), { target: { value: '2026-10-31' } });
    fireEvent.change(screen.getByLabelText('Settlement option'), { target: { value: 'pay_now' } });
    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'Paid' } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
    fireEvent.click(screen.getByRole('button', { name: 'Export CSV' }));

    expect(downloadExtraHoursFinancialRecords).toHaveBeenCalledWith({
      search: '58-60001',
      from: '2026-10-01',
      to: '2026-10-31',
      settlementOption: 'pay_now',
      status: 'Paid',
    });
    expect(screen.queryByRole('button', { name: 'CSV export' })).not.toBeInTheDocument();
    await waitFor(() => {
      expect(getExtraHoursRecords).toHaveBeenLastCalledWith({
        q: '58-60001',
        from: '2026-10-01',
        to: '2026-10-31',
        settlementOption: 'pay_now',
        status: 'Paid',
      });
    });
    expect(await screen.findByText('Matched Student')).toBeInTheDocument();
    expect(screen.queryByText('Other Student')).not.toBeInTheDocument();
  });
});
