import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import CoordinatorGraduationPlans from './CoordinatorGraduationPlans';
import {
  acceptGraduationPlan,
  listSubmittedGraduationPlans,
  rejectGraduationPlan,
} from '../services/graduationPlanService';

vi.mock('../services/graduationPlanService', () => ({
  acceptGraduationPlan: vi.fn(),
  listSubmittedGraduationPlans: vi.fn(),
  rejectGraduationPlan: vi.fn(),
}));

const PLANS = [
  {
    id: 'plan-1',
    status: 'Submitted',
    submittedAt: '2026-04-02T10:00:00.000Z',
    student: {
      id: 'student-1',
      studentId: '58-10101',
      fullName: 'Youssef Karim',
      email: 'youssef.karim@student.guc.edu.eg',
      major: 'Computer Science',
    },
    advisor: {
      id: 'advisor-1',
      fullName: 'Dr. Tariq Mostafa',
      email: 'tariq.mostafa@guc.edu.eg',
    },
  },
  {
    id: 'plan-2',
    status: 'Submitted',
    submittedAt: '2026-04-05T14:00:00.000Z',
    student: {
      id: 'student-2',
      studentId: '58-20202',
      fullName: 'Salma Hassan',
      email: 'salma.hassan@student.guc.edu.eg',
      major: 'Media Engineering',
    },
    advisor: {
      id: 'advisor-2',
      fullName: 'Dr. Nadia Mansour',
      email: 'nadia.mansour@guc.edu.eg',
    },
  },
];

const renderPage = () =>
  render(
    <MemoryRouter initialEntries={['/graduation-plans']}>
      <Routes>
        <Route path="/graduation-plans" element={<CoordinatorGraduationPlans />} />
        <Route path="/dashboard" element={<p>Dashboard page</p>} />
      </Routes>
    </MemoryRouter>,
  );

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('CoordinatorGraduationPlans (Reqs 112-113)', () => {
  it('lists submitted plans and links to graduation history filters', async () => {
    listSubmittedGraduationPlans.mockResolvedValue({
      data: { plans: PLANS, total: PLANS.length },
    });

    renderPage();

    expect(await screen.findByText('58-10101')).toBeInTheDocument();
    expect(screen.getByText('Youssef Karim')).toBeInTheDocument();
    expect(screen.getByText('58-20202')).toBeInTheDocument();
    expect(screen.getByText('Dr. Nadia Mansour')).toBeInTheDocument();
    expect(screen.getAllByText('Submitted', { selector: '.cgp-submitted-badge' })[0])
      .toHaveClass('badge-submitted', 'cgp-submitted-badge');
    expect(listSubmittedGraduationPlans).toHaveBeenCalledWith('');
    expect(screen.getByRole('link', { name: 'Filter plan history' })).toHaveAttribute('href', '/graduation');
  });

  it('uses the same Submitted badge style in the review dialog', async () => {
    listSubmittedGraduationPlans.mockResolvedValue({
      data: { plans: [PLANS[0]], total: 1 },
    });

    renderPage();
    await screen.findByText('58-10101');
    fireEvent.click(screen.getByRole('button', { name: 'Review' }));

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Submitted')).toHaveClass('badge-submitted', 'cgp-submitted-badge');
  });

  it('searches by the entered student ID, Advisor name, or email text', async () => {
    listSubmittedGraduationPlans.mockResolvedValue({
      data: { plans: PLANS, total: PLANS.length },
    });

    renderPage();
    await screen.findByText('58-10101');

    fireEvent.change(screen.getByLabelText('Search submitted plans'), {
      target: { value: 'tariq.mostafa@guc.edu.eg' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));

    await waitFor(() => {
      expect(listSubmittedGraduationPlans).toHaveBeenLastCalledWith('tariq.mostafa@guc.edu.eg');
    });
  });

  it('requires a response note and accepts a plan with the one-year confirmation', async () => {
    listSubmittedGraduationPlans.mockResolvedValue({
      data: { plans: [PLANS[0]], total: 1 },
    });
    acceptGraduationPlan.mockResolvedValue({
      data: { plan: { ...PLANS[0], status: 'Accepted' } },
    });

    renderPage();
    await screen.findByText('58-10101');
    fireEvent.click(screen.getByRole('button', { name: 'Review' }));

    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Accept' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('A response note is required.');
    expect(acceptGraduationPlan).not.toHaveBeenCalled();

    fireEvent.change(within(dialog).getByLabelText('Coordinator response note (required)'), {
      target: { value: 'The remaining requirements can be completed within one year.' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Accept' }));

    await waitFor(() => {
      expect(acceptGraduationPlan).toHaveBeenCalledWith(
        'plan-1',
        'The remaining requirements can be completed within one year.',
      );
    });
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Accepted the graduation plan for 58-10101. This confirms the remaining requirements can be completed within one year.',
    );
    expect(screen.queryByText('58-10101')).not.toBeInTheDocument();
  });

  it('rejects a plan and reports that it returns to the creating Advisor as a private draft', async () => {
    listSubmittedGraduationPlans.mockResolvedValue({
      data: { plans: [PLANS[1]], total: 1 },
    });
    rejectGraduationPlan.mockResolvedValue({
      data: { plan: { ...PLANS[1], status: 'Draft', lastDecision: 'Rejected' } },
    });

    renderPage();
    await screen.findByText('58-20202');
    fireEvent.click(screen.getByRole('button', { name: 'Review' }));

    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('Coordinator response note (required)'), {
      target: { value: 'Please revise the proposed course placement.' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Reject' }));

    await waitFor(() => {
      expect(rejectGraduationPlan).toHaveBeenCalledWith('plan-2', 'Please revise the proposed course placement.');
    });
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Rejected the graduation plan for 58-20202. It has been returned to the creating Advisor as a private draft.',
    );
    expect(screen.queryByText('58-20202')).not.toBeInTheDocument();
  });

  it('shows loading errors and retries without pretending the list loaded', async () => {
    listSubmittedGraduationPlans
      .mockRejectedValueOnce({ response: { data: { message: 'Coordinator access required.' } } })
      .mockResolvedValueOnce({ data: { plans: PLANS, total: PLANS.length } });

    renderPage();
    expect(await screen.findByRole('alert')).toHaveTextContent('Coordinator access required.');

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('58-10101')).toBeInTheDocument();
  });
});
