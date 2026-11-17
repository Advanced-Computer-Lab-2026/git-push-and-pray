import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter } from 'react-router-dom';
import MyGraduationPlan from './MyGraduationPlan';
import { getMyAcceptedGraduationPlan } from '../services/graduationPlanService';

vi.mock('../services/graduationPlanService', () => ({
  getMyAcceptedGraduationPlan: vi.fn(),
}));

const PLAN = {
  id: 'plan-accepted',
  status: 'Accepted',
  submittedAt: '2026-04-01T10:00:00.000Z',
  acceptedAt: '2026-04-02T10:00:00.000Z',
  responseNote: 'Your remaining requirements can be completed within one year.',
  totalRemainingCreditHours: 4,
  advisor: { id: 'advisor-1', fullName: 'Dr. Tariq Mostafa', email: 'tariq.mostafa@guc.edu.eg' },
  remainingCourses: [
    {
      courseCode: 'CSEN 1001',
      courseName: 'Computer and Network Security',
      creditHours: 4,
      prerequisites: ['CSEN 301'],
      assignedTerm: 'Spring 2027',
      offeringSeason: 'Spring',
      fulfillmentType: 'course',
    },
  ],
};

const renderPage = () =>
  render(
    <MemoryRouter>
      <MyGraduationPlan />
    </MemoryRouter>,
  );

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('MyGraduationPlan (Req 114)', () => {
  it('displays the accepted plan, Coordinator note, and planned remaining courses', async () => {
    getMyAcceptedGraduationPlan.mockResolvedValue(PLAN);

    renderPage();

    expect(await screen.findByRole('heading', { name: 'Accepted Graduation Plan' })).toBeInTheDocument();
    expect(screen.getByText('Your remaining requirements can be completed within one year.')).toBeInTheDocument();
    expect(screen.getByText('Dr. Tariq Mostafa')).toBeInTheDocument();
    expect(screen.getAllByText('4', { exact: true })).toHaveLength(2);

    const table = screen.getByRole('table');
    expect(within(table).getByText('CSEN 1001')).toBeInTheDocument();
    expect(within(table).getByText('Computer and Network Security')).toBeInTheDocument();
    expect(within(table).getByText('Spring 2027')).toBeInTheDocument();
    expect(within(table).getByText('Prerequisites: CSEN 301')).toBeInTheDocument();
    expect(getMyAcceptedGraduationPlan).toHaveBeenCalledOnce();
  });

  it('shows that the plan is not available before Coordinator acceptance', async () => {
    getMyAcceptedGraduationPlan.mockRejectedValue({
      response: { status: 404, data: { message: 'You do not have an accepted graduation plan yet.' } },
    });

    renderPage();

    expect(await screen.findByRole('heading', { name: 'No accepted graduation plan yet' })).toBeInTheDocument();
    expect(screen.getByText(/Draft or submitted plans are not visible/)).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('shows API errors and retries the request', async () => {
    getMyAcceptedGraduationPlan
      .mockRejectedValueOnce({ response: { status: 503, data: { message: 'Database is unavailable.' } } })
      .mockResolvedValueOnce(PLAN);

    renderPage();

    expect(await screen.findByRole('alert')).toHaveTextContent('Database is unavailable.');
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

    await waitFor(() => {
      expect(getMyAcceptedGraduationPlan).toHaveBeenCalledTimes(2);
    });
    expect(await screen.findByRole('heading', { name: 'Accepted Graduation Plan' })).toBeInTheDocument();
  });
});
