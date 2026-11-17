import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter } from 'react-router-dom';
import ScheduleActivityHistory from './ScheduleActivityHistory';
import { listScheduleActivityHistory } from '../services/scheduleActivityHistoryService';

vi.mock('../services/scheduleActivityHistoryService', () => ({
  listScheduleActivityHistory: vi.fn(),
}));

const ACTIVITIES = [
  {
    id: 'activity-1',
    actionType: 'reopened',
    actionLabel: 'Schedule reopened',
    occurredAt: '2026-03-11T10:00:00.000Z',
    student: { studentId: '58-10101', fullName: 'Nour Ali' },
    staffMember: {
      fullName: 'Omar Nabil',
      email: 'omar.nabil@guc.edu.eg',
      role: 'coordinator',
    },
    term: { season: 'Spring', academicYear: '2025/2026' },
  },
];

const response = (activities = ACTIVITIES) => ({
  data: { activities, total: activities.length },
});

const renderPage = () =>
  render(
    <MemoryRouter>
      <ScheduleActivityHistory />
    </MemoryRouter>,
  );

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('ScheduleActivityHistory (Reqs 124-125)', () => {
  it('lists activity details and links back to the dashboard', async () => {
    listScheduleActivityHistory.mockResolvedValue(response());

    renderPage();

    expect(await screen.findByText('58-10101')).toBeInTheDocument();
    expect(screen.getByText('Nour Ali')).toBeInTheDocument();
    expect(within(screen.getByRole('table')).getByText('Schedule reopened')).toBeInTheDocument();
    expect(screen.getByText('omar.nabil@guc.edu.eg')).toBeInTheDocument();
    expect(screen.getByText('Spring 2025/2026')).toBeInTheDocument();
    expect(listScheduleActivityHistory).toHaveBeenCalledWith({
      actionType: '',
      startDate: '',
      endDate: '',
      search: '',
    });
    expect(screen.getByRole('link', { name: '← Back to Dashboard' })).toHaveAttribute('href', '/dashboard');
  });

  it('applies action, date-range, and student/staff search filters together', async () => {
    listScheduleActivityHistory.mockResolvedValue(response());

    renderPage();
    await screen.findByText('58-10101');

    fireEvent.change(screen.getByLabelText('Action type'), { target: { value: 'reopened' } });
    fireEvent.change(screen.getByLabelText('Start date'), { target: { value: '2026-03-01' } });
    fireEvent.change(screen.getByLabelText('End date'), { target: { value: '2026-03-31' } });
    fireEvent.change(screen.getByLabelText('Student or staff search'), { target: { value: 'Omar Nabil' } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply filters' }));

    await waitFor(() => {
      expect(listScheduleActivityHistory).toHaveBeenLastCalledWith({
        actionType: 'reopened',
        startDate: '2026-03-01',
        endDate: '2026-03-31',
        search: 'Omar Nabil',
      });
    });
  });

  it('validates the date range before requesting results', async () => {
    listScheduleActivityHistory.mockResolvedValue(response());

    renderPage();
    await screen.findByText('58-10101');
    fireEvent.change(screen.getByLabelText('Start date'), { target: { value: '2026-04-02' } });
    fireEvent.change(screen.getByLabelText('End date'), { target: { value: '2026-04-01' } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply filters' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('The start date must be on or before the end date.');
    expect(listScheduleActivityHistory).toHaveBeenCalledOnce();
  });

  it('shows an empty state and clears applied filters', async () => {
    listScheduleActivityHistory
      .mockResolvedValueOnce(response([]))
      .mockResolvedValueOnce(response());

    renderPage();
    expect(await screen.findByRole('heading', { name: 'No schedule activity found' })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Student or staff search'), { target: { value: '58-99999' } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply filters' }));
    await waitFor(() => expect(listScheduleActivityHistory).toHaveBeenCalledTimes(2));
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));

    await waitFor(() => expect(listScheduleActivityHistory).toHaveBeenCalledTimes(3));
    expect(await screen.findByText('58-10101')).toBeInTheDocument();
  });

  it('shows API errors and retries without hiding the failure', async () => {
    listScheduleActivityHistory
      .mockRejectedValueOnce({ response: { data: { message: 'Activity history is unavailable.' } } })
      .mockResolvedValueOnce(response());

    renderPage();
    expect(await screen.findByRole('alert')).toHaveTextContent('Activity history is unavailable.');

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

    await waitFor(() => expect(listScheduleActivityHistory).toHaveBeenCalledTimes(2));
    expect(await screen.findByText('58-10101')).toBeInTheDocument();
  });
});
