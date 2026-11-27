// Reqs 65-69: Coordinator mandatory-course removal requests page tests.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import CoordinatorRemovalRequests from './CoordinatorRemovalRequests';
import {
  approveRemovalRequest,
  getRemovalRequestDetails,
  listAllRemovalRequests,
  rejectRemovalRequest,
} from '../services/mandatoryRemovalService';

vi.mock('../services/mandatoryRemovalService', () => ({
  listAllRemovalRequests: vi.fn(),
  getRemovalRequestDetails: vi.fn(),
  approveRemovalRequest: vi.fn(),
  rejectRemovalRequest: vi.fn(),
}));

const ADVISORS = [
  { id: 'adv-1', fullName: 'Dr. Tariq Mostafa', email: 'tariq.mostafa@guc.edu.eg' },
  { id: 'adv-2', fullName: 'Dr. Nadia Mansour', email: 'nadia.mansour@guc.edu.eg' },
];

const REQUESTS = [
  {
    id: 'req-1',
    status: 'Pending',
    category: 'makeup_eligibility',
    makeupType: 'first-makeup',
    reason: 'Approved first makeup registration attached.',
    responseNote: '',
    submissionDate: '2026-04-02T10:00:00.000Z',
    student: {
      id: 'sp-1',
      studentId: '58-10101',
      fullName: 'Youssef Karim',
      email: 'youssef.karim@student.guc.edu.eg',
      major: 'Computer Science',
      currentSemester: 5,
      academicStanding: 'Good Standing',
      gpa: 2.35,
    },
    course: {
      id: 'c-1',
      code: 'CSEN 202',
      name: 'Introduction to Programming',
      creditHours: 6,
    },
    advisor: ADVISORS[0],
  },
  {
    id: 'req-2',
    status: 'Rejected',
    category: 'deferral',
    makeupType: null,
    reason: 'Requested deferral for math.',
    responseNote: 'Insufficient deferral grounds.',
    submissionDate: '2026-03-10T10:00:00.000Z',
    reviewedAt: '2026-03-11T12:00:00.000Z',
    reviewedBy: { id: 'coord-1', fullName: 'Coordinator One', email: 'coord@guc.edu.eg' },
    student: {
      id: 'sp-2',
      studentId: '58-20202',
      fullName: 'Salma Hassan',
      email: 'salma.hassan@student.guc.edu.eg',
      major: 'Media Engineering',
      currentSemester: 7,
      academicStanding: 'Good Standing',
      gpa: 3.1,
    },
    course: {
      id: 'c-2',
      code: 'MATH 203',
      name: 'Mathematics II',
      creditHours: 8,
    },
    advisor: ADVISORS[1],
  },
];

const renderPage = () =>
  render(
    <MemoryRouter initialEntries={['/removal-requests']}>
      <Routes>
        <Route path="/removal-requests" element={<CoordinatorRemovalRequests />} />
        <Route path="/dashboard" element={<p>Dashboard page</p>} />
      </Routes>
    </MemoryRouter>,
  );

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('CoordinatorRemovalRequests (Reqs 65-69)', () => {
  it('Req 65: lists all removal requests and places Refresh in the page header', async () => {
    listAllRemovalRequests.mockResolvedValue({
      data: { requests: REQUESTS, total: 2, filterOptions: { advisors: ADVISORS } },
    });

    renderPage();

    expect(await screen.findByText('CSEN 202')).toBeInTheDocument();
    expect(screen.getByText('58-10101')).toBeInTheDocument();
    expect(screen.getByText('Youssef Karim')).toBeInTheDocument();
    expect(screen.getByText('MATH 203')).toBeInTheDocument();
    expect(screen.getByText('58-20202')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Back to Dashboard/i })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Refresh' }).closest('header')).toHaveClass('page-hero');
  });

  it('Reqs 66-67: searches by text and filters by advisor, status, and date range', async () => {
    listAllRemovalRequests.mockResolvedValue({
      data: { requests: REQUESTS, total: 2, filterOptions: { advisors: ADVISORS } },
    });

    renderPage();
    await screen.findByText('CSEN 202');

    fireEvent.change(screen.getByLabelText('Search'), { target: { value: '58-10101' } });
    await waitFor(() => {
      expect(listAllRemovalRequests).toHaveBeenLastCalledWith(
        expect.objectContaining({ search: '58-10101' }),
      );
    });

    fireEvent.change(screen.getByLabelText('Requesting Advisor'), { target: { value: 'adv-1' } });
    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'Pending' } });
    fireEvent.change(screen.getByLabelText('Submitted From'), { target: { value: '2026-04-01' } });
    fireEvent.change(screen.getByLabelText('Submitted To'), { target: { value: '2026-04-10' } });

    await waitFor(() => {
      expect(listAllRemovalRequests).toHaveBeenLastCalledWith({
        search: '58-10101',
        advisorId: 'adv-1',
        status: 'Pending',
        startDate: '2026-04-01',
        endDate: '2026-04-10',
      });
    });

    fireEvent.click(screen.getByRole('button', { name: /Clear \(5\)/ }));
    await waitFor(() => {
      expect(listAllRemovalRequests).toHaveBeenLastCalledWith({
        search: '',
        advisorId: 'all',
        status: 'all',
        startDate: '',
        endDate: '',
      });
    });
  });

  it('Req 68: opens the details modal for a selected request (including reviewed response note) and closes cleanly', async () => {
    listAllRemovalRequests.mockResolvedValue({
      data: { requests: REQUESTS, total: 2, filterOptions: { advisors: ADVISORS } },
    });
    getRemovalRequestDetails.mockResolvedValue({ data: { request: REQUESTS[1] } });

    renderPage();
    await screen.findByText('MATH 203');

    fireEvent.click(screen.getByRole('button', { name: 'View details' }));

    const dialog = await screen.findByRole('dialog');
    expect(getRemovalRequestDetails).toHaveBeenCalledWith('req-2');
    expect(within(dialog).getByText('Salma Hassan')).toBeInTheDocument();
    expect(within(dialog).getByText('salma.hassan@student.guc.edu.eg')).toBeInTheDocument();
    expect(within(dialog).getByText('Requested deferral for math.')).toBeInTheDocument();
    expect(within(dialog).getByText('Insufficient deferral grounds.')).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('Req 69: validates required response note and handles approve and reject decisions', async () => {
    listAllRemovalRequests.mockResolvedValue({
      data: { requests: REQUESTS, total: 2, filterOptions: { advisors: ADVISORS } },
    });
    getRemovalRequestDetails.mockResolvedValue({ data: { request: REQUESTS[0] } });
    approveRemovalRequest.mockResolvedValue({
      data: {
        request: { ...REQUESTS[0], status: 'Approved', responseNote: 'Exam registration verified.' },
        draftSchedulesUpdated: 1,
      },
    });

    renderPage();
    await screen.findByText('CSEN 202');

    fireEvent.click(screen.getByRole('button', { name: 'Review' }));
    const dialog = await screen.findByRole('dialog');

    // Empty note blocks submission
    fireEvent.click(within(dialog).getByRole('button', { name: 'Approve' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('A response note is required.');
    expect(approveRemovalRequest).not.toHaveBeenCalled();

    // Valid note approves request
    fireEvent.change(within(dialog).getByLabelText(/Coordinator Response Note/), {
      target: { value: 'Exam registration verified.' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Approve' }));

    await waitFor(() => {
      expect(approveRemovalRequest).toHaveBeenCalledWith('req-1', 'Exam registration verified.');
    });
    expect(await screen.findByRole('status')).toHaveTextContent(
      /Approved removal of CSEN 202.*1 unprocessed draft schedule/i,
    );

    // Rejection flow
    const pendingSecond = { ...REQUESTS[0], id: 'req-3' };
    getRemovalRequestDetails.mockResolvedValueOnce({ data: { request: pendingSecond } });
    rejectRemovalRequest.mockResolvedValue({
      data: {
        request: { ...pendingSecond, status: 'Rejected', responseNote: 'Missing signature.' },
        draftSchedulesUpdated: 0,
      },
    });

    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
    listAllRemovalRequests.mockResolvedValue({
      data: { requests: [pendingSecond], total: 1, filterOptions: { advisors: ADVISORS } },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    await screen.findByRole('button', { name: 'Review' });
    fireEvent.click(screen.getByRole('button', { name: 'Review' }));

    const dialog2 = await screen.findByRole('dialog');
    fireEvent.change(within(dialog2).getByLabelText(/Coordinator Response Note/), {
      target: { value: 'Missing signature.' },
    });
    fireEvent.click(within(dialog2).getByRole('button', { name: 'Reject' }));

    await waitFor(() => {
      expect(rejectRemovalRequest).toHaveBeenCalledWith('req-3', 'Missing signature.');
    });
    expect(await screen.findByRole('status')).toHaveTextContent(/Rejected removal request for CSEN 202/i);
  });
});

