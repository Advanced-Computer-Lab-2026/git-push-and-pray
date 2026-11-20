import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter } from 'react-router-dom';
import CoordinatorExtraHoursFinancialRecordsPage from './CoordinatorExtraHoursFinancialRecordsPage';
import {
  downloadExtraHoursFinancialRecords,
  getExtraHoursFinancialRecords,
} from '../services/extraHoursFinancialRecordsService';

vi.mock('../services/extraHoursFinancialRecordsService', () => ({
  downloadExtraHoursFinancialRecords: vi.fn(),
  getExtraHoursFinancialRecords: vi.fn(),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const renderPage = () =>
  render(
    <MemoryRouter>
      <CoordinatorExtraHoursFinancialRecordsPage />
    </MemoryRouter>,
  );

describe('CoordinatorExtraHoursFinancialRecordsPage (Req 127)', () => {
  it('shows financial records and exports without adding a search filter', async () => {
    getExtraHoursFinancialRecords.mockResolvedValue([
      {
        id: 'payment-1',
        studentId: '58-60001',
        studentName: 'Test Student',
        requestId: 'request-1',
        amount: 1600,
        currency: 'EGP',
        settlementOption: 'Pay Now',
        paymentChannel: 'Wallet',
        reference: 'WLT-123',
        date: '2026-10-12T10:00:00.000Z',
        status: 'Paid',
      },
    ]);
    downloadExtraHoursFinancialRecords.mockResolvedValue('extra-hours-financial-records.csv');

    renderPage();
    expect(await screen.findByText('WLT-123')).toBeInTheDocument();
    expect(screen.getByText('58-60001')).toBeInTheDocument();
    expect(screen.getByText('Test Student')).toBeInTheDocument();
    expect(screen.getByRole('table')).toBeInTheDocument();
    expect(screen.queryByRole('search')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Export CSV' }));

    expect(downloadExtraHoursFinancialRecords).toHaveBeenCalledOnce();
    expect(downloadExtraHoursFinancialRecords).toHaveBeenCalledWith();
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Financial records exported as extra-hours-financial-records.csv.',
    );
  });

  it('shows an empty state when no payment or deferred-charge records exist', async () => {
    getExtraHoursFinancialRecords.mockResolvedValue([]);

    renderPage();

    expect(await screen.findByRole('heading', { name: 'No financial records found' })).toBeInTheDocument();
  });

  it('shows load failures and allows the user to retry', async () => {
    getExtraHoursFinancialRecords
      .mockRejectedValueOnce(new Error('Records service unavailable.'))
      .mockResolvedValueOnce([]);

    renderPage();
    expect(await screen.findByRole('alert')).toHaveTextContent('Records service unavailable.');
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

    await waitFor(() => expect(getExtraHoursFinancialRecords).toHaveBeenCalledTimes(2));
    expect(await screen.findByRole('heading', { name: 'No financial records found' })).toBeInTheDocument();
  });

  it('shows export failures and allows the user to retry', async () => {
    downloadExtraHoursFinancialRecords
      .mockRejectedValueOnce(new Error('Export service unavailable.'))
      .mockResolvedValueOnce('records.csv');

    renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'Export CSV' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Export service unavailable.');
    fireEvent.click(screen.getByRole('button', { name: 'Export CSV' }));

    await waitFor(() => expect(downloadExtraHoursFinancialRecords).toHaveBeenCalledTimes(2));
    expect(await screen.findByRole('status')).toHaveTextContent('Financial records exported as records.csv.');
  });
});
