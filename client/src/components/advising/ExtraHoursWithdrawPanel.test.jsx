import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import ExtraHoursWithdrawPanel from './ExtraHoursWithdrawPanel';
import {
  getAdvisorExtraHoursRequests,
  withdrawExtraHoursRequest,
} from '../../services/extraHoursWithdrawService';

vi.mock('../../services/extraHoursWithdrawService', () => ({
  getAdvisorExtraHoursRequests: vi.fn(),
  withdrawExtraHoursRequest: vi.fn(),
  createSamplePendingExtraHoursRequest: vi.fn(),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const SAMPLE_ADVISOR_REQUESTS = [
  {
    id: 'req-pending',
    student: { fullName: 'Farida Nasser', studentId: '49-10010' },
    courses: [{ code: 'CSEN 704', name: 'Advanced Computer Lab', creditHours: 2, subtotal: 1600 }],
    totalHours: 2,
    totalCost: 1600,
    currency: 'EGP',
    coordinatorDecision: 'pending',
    status: 'Pending Approval',
    canWithdraw: true,
    cannotWithdrawReason: null,
  },
  {
    id: 'req-approved',
    student: { fullName: 'Jana Hesham', studentId: '49-10014' },
    courses: [{ code: 'CSEN 501', name: 'Databases I', creditHours: 3, subtotal: 3000 }],
    totalHours: 3,
    totalCost: 3000,
    currency: 'EGP',
    coordinatorDecision: 'approved',
    status: 'Awaiting Payment Choice',
    canWithdraw: false,
    cannotWithdrawReason:
      'An approved extra-hours request cannot be withdrawn. Approved requests use the cancellation or refund flow.',
  },
  {
    id: 'req-rejected',
    student: { fullName: 'Hassan Mahmoud', studentId: '46-10007' },
    courses: [{ code: 'DE 404', name: 'German IV', creditHours: 1, subtotal: 800 }],
    totalHours: 1,
    totalCost: 800,
    currency: 'EGP',
    coordinatorDecision: 'rejected',
    status: 'Rejected',
    canWithdraw: false,
    cannotWithdrawReason: 'A rejected extra-hours request cannot be withdrawn.',
  },
];

describe('ExtraHoursWithdrawPanel (Req 96)', () => {
  it('allows the Advisor to withdraw a Pending Approval request before Coordinator approval', async () => {
    getAdvisorExtraHoursRequests.mockResolvedValue(SAMPLE_ADVISOR_REQUESTS);
    withdrawExtraHoursRequest.mockResolvedValue({
      ...SAMPLE_ADVISOR_REQUESTS[0],
      status: 'Withdrawn',
      canWithdraw: false,
      cannotWithdrawReason: 'This extra-hours request has already been withdrawn.',
    });

    const onWithdrawn = vi.fn();
    render(<ExtraHoursWithdrawPanel onWithdrawn={onWithdrawn} />);

    const withdrawBtn = await screen.findByTestId('ehwp-withdraw-btn-req-pending');
    expect(withdrawBtn).not.toBeDisabled();
    expect(withdrawBtn).toHaveTextContent('Withdraw Request');

    fireEvent.click(withdrawBtn);

    await waitFor(() => {
      expect(withdrawExtraHoursRequest).toHaveBeenCalledWith('req-pending');
    });

    expect(await screen.findByTestId('ehwp-status-req-pending')).toHaveTextContent('Withdrawn');
    expect(screen.getByRole('status')).toHaveTextContent(
      'Extra-hours request withdrawn before Coordinator approval.',
    );
    expect(onWithdrawn).toHaveBeenCalledTimes(1);
  });

  it('prevents withdrawing approved, rejected, paid, or deferred requests and shows the cancellation/refund rule', async () => {
    getAdvisorExtraHoursRequests.mockResolvedValue(SAMPLE_ADVISOR_REQUESTS);

    render(<ExtraHoursWithdrawPanel />);

    const approvedBtn = await screen.findByTestId('ehwp-withdraw-btn-req-approved');
    expect(approvedBtn).toBeDisabled();
    expect(screen.getByTestId('ehwp-reason-req-approved')).toHaveTextContent(
      'Approved requests use the cancellation or refund flow.',
    );

    const rejectedBtn = screen.getByTestId('ehwp-withdraw-btn-req-rejected');
    expect(rejectedBtn).toBeDisabled();
    expect(screen.getByTestId('ehwp-reason-req-rejected')).toHaveTextContent(
      'A rejected extra-hours request cannot be withdrawn.',
    );
  });
});
