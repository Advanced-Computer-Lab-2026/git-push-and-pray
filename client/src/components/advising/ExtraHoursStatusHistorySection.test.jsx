import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import ExtraHoursStatusHistorySection from './ExtraHoursStatusHistorySection';
import { getExtraHoursStatusHistory } from '../../services/extraHoursStatusHistoryService';

vi.mock('../../services/extraHoursStatusHistoryService', () => ({
  getExtraHoursStatusHistory: vi.fn(),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const SAMPLE_REQUESTS = [
  {
    id: 'req-awaiting',
    student: { fullName: 'Farida Nasser', studentId: '49-10010' },
    termLabel: 'Spring 2026/2027',
    courses: [{ code: 'CSEN 703', name: 'Analysis of Algorithms', creditHours: 2, subtotal: 1600 }],
    totalHours: 2,
    totalCost: 1600,
    currency: 'EGP',
    coordinatorDecision: 'Approved',
    coordinatorNote: 'Approved for graduation.',
    currentStatus: 'Awaiting Payment Choice',
    history: [
      {
        stage: 'submitted',
        status: 'Pending Approval',
        title: 'Request Submitted by Advisor',
        actor: 'Dr. Advisor',
        detail: 'Requested 2 extra credit hour(s).',
        occurredAt: '2026-10-01T09:00:00.000Z',
      },
      {
        stage: 'coordinator_decision',
        coordinatorDecision: 'Approved',
        status: 'Awaiting Payment Choice',
        title: 'Coordinator Approved — Awaiting Payment Choice',
        actor: 'Dr. Coordinator',
        detail: 'Approved for graduation.',
        occurredAt: '2026-10-02T10:00:00.000Z',
      },
    ],
  },
  {
    id: 'req-paid',
    student: { fullName: 'Jana Hesham', studentId: '49-10014' },
    termLabel: 'Fall 2026/2027',
    courses: [{ code: 'CSEN 501', name: 'Databases I', creditHours: 3, subtotal: 3000 }],
    totalHours: 3,
    totalCost: 3000,
    currency: 'EGP',
    coordinatorDecision: 'Approved',
    coordinatorNote: 'Confirmed.',
    currentStatus: 'Paid',
    history: [
      {
        stage: 'settlement',
        status: 'Failed',
        title: 'Payment Failed (Third-Party Gateway (•••• 4242))',
        actor: 'Jana Hesham',
        detail: 'Ref: EHP-FAIL-1 · EGP 3000',
        occurredAt: '2026-10-03T10:00:00.000Z',
      },
      {
        stage: 'settlement',
        status: 'Cancelled',
        title: 'Payment Cancelled (Third-Party Gateway)',
        actor: 'Jana Hesham',
        detail: 'Ref: EHP-CANC-1 · EGP 3000',
        occurredAt: '2026-10-03T10:15:00.000Z',
      },
      {
        stage: 'settlement',
        status: 'Paid',
        title: 'Payment Paid (Student Wallet)',
        actor: 'Jana Hesham',
        detail: 'Ref: EHP-PAID-1 · EGP 3000',
        occurredAt: '2026-10-03T11:00:00.000Z',
      },
    ],
  },
  {
    id: 'req-deferred',
    student: { fullName: 'Hassan Mahmoud', studentId: '46-10007' },
    termLabel: 'Spring 2026/2027',
    courses: [{ code: 'HUMA 201', name: 'Academic Writing', creditHours: 2, subtotal: 1600 }],
    totalHours: 2,
    totalCost: 1600,
    currency: 'EGP',
    coordinatorDecision: 'Approved',
    coordinatorNote: '',
    currentStatus: 'Deferred to Next Installment',
    history: [
      {
        stage: 'settlement',
        status: 'Deferred to Next Installment',
        title: 'Deferred to Next Installment Confirmed',
        actor: 'Hassan Mahmoud',
        detail: 'Next University Tuition Installment · Ref: EHD-001 · EGP 1600',
        occurredAt: '2026-10-04T12:00:00.000Z',
      },
    ],
  },
  {
    id: 'req-refunded',
    student: { fullName: 'Hassan Mahmoud', studentId: '46-10007' },
    termLabel: 'Fall 2025/2026',
    courses: [{ code: 'DE 404', name: 'German IV', creditHours: 1, subtotal: 800 }],
    totalHours: 1,
    totalCost: 800,
    currency: 'EGP',
    coordinatorDecision: 'Approved',
    coordinatorNote: 'Course later dropped within refund window.',
    currentStatus: 'Refunded',
    history: [
      {
        stage: 'settlement',
        status: 'Refunded',
        title: 'Payment Refunded (Student Wallet)',
        actor: 'Hassan Mahmoud',
        detail: 'Ref: EHP-REF-1 · EGP 800',
        occurredAt: '2026-10-05T14:00:00.000Z',
      },
    ],
  },
];

describe('ExtraHoursStatusHistorySection (Req 95)', () => {
  it('displays Coordinator decisions and statuses (Awaiting Payment Choice, Paid, Deferred to Next Installment, Failed, Cancelled, Refunded)', async () => {
    getExtraHoursStatusHistory.mockResolvedValue(SAMPLE_REQUESTS);

    render(<ExtraHoursStatusHistorySection />);

    expect(await screen.findByTestId('ehsh-card-req-awaiting')).toBeInTheDocument();
    expect(screen.getByTestId('ehsh-decision-req-awaiting')).toHaveTextContent('Approved');
    expect(screen.getByTestId('ehsh-status-req-awaiting')).toHaveTextContent('Awaiting Payment Choice');

    expect(screen.getByTestId('ehsh-status-req-paid')).toHaveTextContent('Paid');
    expect(screen.getByTestId('ehsh-status-req-deferred')).toHaveTextContent('Deferred to Next Installment');
    expect(screen.getByTestId('ehsh-status-req-refunded')).toHaveTextContent('Refunded');

    expect(screen.getByText('Failed')).toBeInTheDocument();
    expect(screen.getByText('Cancelled')).toBeInTheDocument();
  });

  it('allows Advisors and Coordinators to filter by Student ID when showStudentSearch is enabled', async () => {
    getExtraHoursStatusHistory.mockResolvedValue(SAMPLE_REQUESTS);

    render(<ExtraHoursStatusHistorySection showStudentSearch />);

    await screen.findByTestId('ehsh-card-req-awaiting');

    const input = screen.getByLabelText('Filter by Student ID');
    fireEvent.change(input, { target: { value: '49-10010' } });
    fireEvent.click(screen.getByRole('button', { name: 'Filter' }));

    await waitFor(() => {
      expect(getExtraHoursStatusHistory).toHaveBeenCalledWith({ studentId: '49-10010' });
    });
  });

  it('renders an empty state when no extra-hours requests exist', async () => {
    getExtraHoursStatusHistory.mockResolvedValue([]);
    render(<ExtraHoursStatusHistorySection />);
    expect(await screen.findByText('No extra-hours requests found.')).toBeInTheDocument();
  });
});
