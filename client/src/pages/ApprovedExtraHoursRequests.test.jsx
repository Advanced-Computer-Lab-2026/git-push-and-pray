import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import ApprovedExtraHoursRequests from './ApprovedExtraHoursRequests';
import { getApprovedExtraHoursRequest, getApprovedExtraHoursRequests } from '../services/extraHoursRequestService';
import { requestFinancialReversal } from '../services/extraHoursReversalService';

vi.mock('../services/extraHoursRequestService', () => ({
  getApprovedExtraHoursRequests: vi.fn(),
  getApprovedExtraHoursRequest: vi.fn(),
}));

vi.mock('../services/extraHoursFinancialHistoryService', () => ({
  getMyExtraHoursFinancialHistory: vi.fn().mockResolvedValue([]),
}));

vi.mock('../services/extraHoursStatusHistoryService', () => ({
  getExtraHoursStatusHistory: vi.fn().mockResolvedValue([]),
}));

vi.mock('../services/extraHoursReversalService', () => ({ requestFinancialReversal: vi.fn() }));

vi.mock('../services/extraHoursReceiptConfirmationService', () => ({
  getExtraHoursReceiptConfirmation: vi.fn().mockResolvedValue(null),
  downloadExtraHoursReceiptConfirmationPdf: vi.fn(),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const request = (id, overrides = {}) => ({
  id,
  term: { label: 'Spring 2026/2027' },
  advisor: { fullName: 'Advisor One' },
  decidedBy: { fullName: 'Coord One' },
  decidedAt: '2026-10-05T10:00:00.000Z',
  submittedAt: '2026-10-01T10:00:00.000Z',
  coordinatorNote: 'Eligibility confirmed.',
  status: 'Awaiting Payment Choice',
  currency: 'EGP',
  courses: [
    { code: 'CSEN 401', name: 'Computer Programming Lab', creditHours: 2, isRepeated: true, pricePerHour: 1000, subtotal: 2000 },
    { code: 'DE 404', name: 'German IV', creditHours: 1, isRepeated: false, pricePerHour: 800, subtotal: 800 },
  ],
  totalHours: 3,
  totalCost: 2800,
  ...overrides,
});

describe('ApprovedExtraHoursRequests (Req 88)', () => {
  it('shows courses, credit hours, price per hour, subtotals and the total cost', async () => {
    getApprovedExtraHoursRequests.mockResolvedValue([request('r1')]);
    render(<ApprovedExtraHoursRequests />);

    expect(await screen.findByText('CSEN 401')).toBeInTheDocument();
    expect(screen.getByText('DE 404')).toBeInTheDocument();
    expect(screen.getByText('Repeated')).toBeInTheDocument();
    expect(screen.getByText('Price per hour')).toBeInTheDocument();
    expect(screen.getByTestId('ehr-total')).toHaveTextContent('2,800');
    expect(screen.getByText(/Eligibility confirmed/)).toBeInTheDocument();
    expect(screen.getAllByText('Awaiting Payment Choice').length).toBeGreaterThan(0);
  });

  it('loads another request when it is selected', async () => {
    const second = request('r2', { status: 'Deferred to Next Installment', totalCost: 1600, totalHours: 2, courses: [{ code: 'HUMA 101', name: 'Humanities', creditHours: 2, isRepeated: false, pricePerHour: 800, subtotal: 1600 }] });
    getApprovedExtraHoursRequests.mockResolvedValue([request('r1'), second]);
    getApprovedExtraHoursRequest.mockResolvedValue(second);
    render(<ApprovedExtraHoursRequests />);

    await screen.findByText('CSEN 401');
    fireEvent.click(screen.getAllByRole('button')[1]);
    await waitFor(() => expect(getApprovedExtraHoursRequest).toHaveBeenCalledWith('r2'));
    expect(await screen.findByText('HUMA 101')).toBeInTheDocument();
    expect(screen.getByTestId('ehr-total')).toHaveTextContent('1,600');
  });

  it('shows an empty state when nothing is approved', async () => {
    getApprovedExtraHoursRequests.mockResolvedValue([]);
    render(<ApprovedExtraHoursRequests />);
    expect(await screen.findByText('No approved extra-hours requests')).toBeInTheDocument();
  });

  it('submits the reason for a settled charge and shows a pending reversal', async () => {
    getApprovedExtraHoursRequests.mockResolvedValue([request('r-paid', { status: 'Paid' })]);
    requestFinancialReversal.mockResolvedValue({ reversalRequest: { status: 'Pending', reason: 'The course was dropped.' } });
    render(<ApprovedExtraHoursRequests />);

    fireEvent.click(await screen.findByRole('button', { name: 'Request reversal' }));
    expect(screen.getByRole('button', { name: 'Submit request' })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'The course was dropped.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Submit request' }));

    expect(await screen.findByText('Reversal request awaiting review.')).toBeInTheDocument();
    expect(requestFinancialReversal).toHaveBeenCalledWith('r-paid', 'The course was dropped.');
    expect(screen.queryByRole('button', { name: 'Request reversal' })).not.toBeInTheDocument();
  });

  it('shows an error when loading fails', async () => {
    getApprovedExtraHoursRequests.mockRejectedValue(new Error('network'));
    render(<ApprovedExtraHoursRequests />);
    expect(await screen.findByRole('alert')).toHaveTextContent('could not load');
  });
});
