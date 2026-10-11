import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter } from 'react-router-dom';
import AdvisingTab from './AdvisingTab';
import { getMyAdvisor } from '../services/studentService';
import { useAuth } from '../context/AuthContext';

vi.mock('../services/studentService', () => ({ getMyAdvisor: vi.fn() }));
vi.mock('../context/AuthContext', () => ({ useAuth: vi.fn() }));
vi.mock('../services/termService', () => ({ termService: { getTerms: vi.fn().mockResolvedValue({ data: [] }) } }));
vi.mock('../services/view_advisor_schedule_service', () => ({ advisingService: { getStudentPreferences: vi.fn() } }));

const renderAs = (role) => {
  useAuth.mockReturnValue({ user: { id: 'u1', role } });
  return render(<MemoryRouter><AdvisingTab /></MemoryRouter>);
};

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('Advising tab — my assigned advisor (Req 15)', () => {
  it('shows the assigned advisor name and GUC email to an advising student', async () => {
    getMyAdvisor.mockResolvedValue({ data: { advisor: { fullName: 'Mona Adel', email: 'seed.advisor1@guc.edu.eg' } } });
    renderAs('advising-student');

    expect(screen.getByRole('status')).toHaveTextContent('Loading your advisor');
    expect(await screen.findByText('Mona Adel')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'seed.advisor1@guc.edu.eg' })).toHaveAttribute('href', 'mailto:seed.advisor1@guc.edu.eg');
  });

  it('shows the unassigned state when the student has no (or a removed) advisor', async () => {
    getMyAdvisor.mockResolvedValue({ data: { advisor: null } });
    renderAs('advising-student');

    expect(await screen.findByText('No advisor has been assigned to you yet.')).toBeInTheDocument();
  });

  it('shows an error with a retry button when loading fails', async () => {
    getMyAdvisor
      .mockRejectedValueOnce({ response: { data: { message: 'Database is not connected.' } } })
      .mockResolvedValueOnce({ data: { advisor: null } });
    renderAs('advising-student');

    expect(await screen.findByRole('alert')).toHaveTextContent('Database is not connected.');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('No advisor has been assigned to you yet.')).toBeInTheDocument();
    expect(getMyAdvisor).toHaveBeenCalledTimes(2);
  });

  it('keeps the Req 58 preference lookup for advisors and coordinators and never shows them the advisor card', async () => {
    for (const role of ['advisor', 'coordinator']) {
      renderAs(role);
      expect(await screen.findByRole('heading', { name: 'Student scheduling preferences' })).toBeInTheDocument();
      expect(screen.queryByText('My assigned advisor')).not.toBeInTheDocument();
      cleanup();
    }
    expect(getMyAdvisor).not.toHaveBeenCalled();
  });
});
