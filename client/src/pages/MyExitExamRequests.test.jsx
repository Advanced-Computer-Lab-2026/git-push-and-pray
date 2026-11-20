import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter } from 'react-router-dom';
import MyExitExamRequests from './MyExitExamRequests';
import { listMyExitExamRequests } from '../services/exitExamService';

vi.mock('../services/exitExamService', () => ({
  listMyExitExamRequests: vi.fn(),
}));

const REQUESTS = [
  {
    id: 'request-1',
    status: 'Rejected',
    reason: 'The course is not offered before graduation.',
    responseNote: 'The course must be placed in a valid term.',
    submittedAt: '2026-03-04T10:00:00.000Z',
    reviewedAt: '2026-03-05T10:00:00.000Z',
    course: { id: 'course-1', code: 'CSEN 901', name: 'Artificial Intelligence' },
    advisor: { id: 'advisor-1', fullName: 'Dr. Tariq Mostafa', email: 'tariq.mostafa@guc.edu.eg' },
    coordinator: { id: 'coord-1', fullName: 'Dr. Nadia Mansour', email: 'nadia.mansour@guc.edu.eg' },
  },
  {
    id: 'request-2',
    status: 'Pending',
    reason: 'No valid term placement remains.',
    responseNote: '',
    submittedAt: '2026-03-06T10:00:00.000Z',
    reviewedAt: null,
    course: { id: 'course-2', code: 'MATH 1001', name: 'Mathematics' },
    advisor: { id: 'advisor-1', fullName: 'Dr. Tariq Mostafa', email: 'tariq.mostafa@guc.edu.eg' },
    coordinator: null,
  },
];

const renderPage = () =>
  render(
    <MemoryRouter>
      <MyExitExamRequests />
    </MemoryRouter>,
  );

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('MyExitExamRequests (Req 115)', () => {
  it('displays each request status and its Coordinator response', async () => {
    listMyExitExamRequests.mockResolvedValue(REQUESTS);

    renderPage();

    expect(await screen.findByText('CSEN 901')).toBeInTheDocument();
    expect(screen.getByText('Artificial Intelligence')).toBeInTheDocument();
    expect(screen.getByText('Rejected')).toBeInTheDocument();
    expect(screen.getByText('The course must be placed in a valid term.')).toBeInTheDocument();
    expect(screen.getByText('Dr. Nadia Mansour')).toBeInTheDocument();

    const pendingCard = screen.getByText('MATH 1001').closest('article');
    expect(within(pendingCard).getByText('Pending')).toBeInTheDocument();
    expect(within(pendingCard).getByText('Your request is waiting for the Coordinator’s decision.')).toBeInTheDocument();
    expect(listMyExitExamRequests).toHaveBeenCalledOnce();
  });

  it('shows an empty state when the student has no exit-exam requests', async () => {
    listMyExitExamRequests.mockResolvedValue([]);

    renderPage();

    expect(await screen.findByRole('heading', { name: 'No exit-exam requests' })).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Your exit-exam requests' })).not.toBeInTheDocument();
  });

  it('shows API errors and retries loading requests', async () => {
    listMyExitExamRequests
      .mockRejectedValueOnce({ response: { data: { message: 'Advising student profile not found.' } } })
      .mockResolvedValueOnce(REQUESTS);

    renderPage();

    expect(await screen.findByRole('alert')).toHaveTextContent('Advising student profile not found.');
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

    await waitFor(() => {
      expect(listMyExitExamRequests).toHaveBeenCalledTimes(2);
    });
    expect(await screen.findByText('CSEN 901')).toBeInTheDocument();
  });
});
