import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import useCalendarData from '../components/dashboard/useCalendarData';
import Dashboard from './Dashboard';

const dashboardDate = new Date().toLocaleDateString('en-GB', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  timeZone: 'Africa/Cairo',
});

vi.mock('../context/AuthContext', () => ({ useAuth: vi.fn() }));
vi.mock('../components/dashboard/useCalendarData', () => ({ default: vi.fn() }));
vi.mock('../components/dashboard/DashboardCalendar', () => ({ default: () => null }));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

it('connects coordinator dashboard controls to their profile, schedule and review workflows', () => {
  useAuth.mockReturnValue({
    user: { role: 'coordinator', fullName: 'Mariam Hassan', email: 'mariam@example.edu' },
  });
  useCalendarData.mockReturnValue({
    terms: [],
    schedule: null,
    scheduleTerm: null,
    summary: null,
    loading: false,
    errors: [],
  });

  render(<MemoryRouter><Dashboard /></MemoryRouter>);

  expect(screen.getByRole('link', { name: 'Your coordinator profile' }).getAttribute('href')).toBe('/profile');
  expect(screen.getByText(dashboardDate).closest('a')).toBeNull();
  expect(screen.queryByText('Open schedules')).toBeNull();
  expect(screen.getByRole('navigation', { name: 'Coordinator review actions' })).toBeTruthy();
  expect(screen.getByRole('link', { name: 'Review pending work' }).getAttribute('href')).toBe('/coordinator/pending-work');
  expect(screen.getByRole('link', { name: 'Review course removal requests' }).getAttribute('href')).toBe('/removal-requests');
  expect(screen.getByRole('link', { name: 'Review student slot changes' }).getAttribute('href')).toBe('/slot-change-requests');
  expect(screen.getByRole('link', { name: 'Review graduation plans' }).getAttribute('href')).toBe('/graduation-plans');
});
