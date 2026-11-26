import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import DashboardCalendar from './DashboardCalendar';
import useCalendarData from './useCalendarData';
import { dateKey, dayClasses, termEvents } from './calendarDates';
import { termService } from '../../services/termService';
import { getMyWeeklySchedule } from '../../services/weeklyScheduleService';
import apiClient from '../../services/apiClient';

vi.mock('../../services/termService', () => ({ termService: { getTerms: vi.fn() } }));
vi.mock('../../services/weeklyScheduleService', () => ({ getMyWeeklySchedule: vi.fn() }));
vi.mock('../../services/apiClient', () => ({ default: { get: vi.fn() } }));

function Calendar({ role }) {
  const data = useCalendarData(role);
  return <DashboardCalendar role={role} data={data} />;
}

const today = dateKey(new Date());
const term = {
  _id: 'term', academicYear: '2026/27', season: 'Winter',
  dates: { teachingStart: today, teachingEnd: today, advisingDeadline: today, normalSwapDeadline: today },
};
const weekday = new Date(today + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
const schedule = { term, week: [{ day: weekday, sessions: [{ courseName: 'Networks', startTime: '10:15', endTime: '11:45' }] }] };
afterEach(() => { cleanup(); vi.clearAllMocks(); });

it.each([
  ['normal-student', ['Group swap deadline']],
  ['advising-student', ['Advising deadline']],
  ['advisor', ['Advising deadline']],
  ['coordinator', ['Advising deadline', 'Group swap deadline']],
  ['administrator', ['Advising deadline', 'Group swap deadline']],
])('shows the relevant deadlines for %s', (role, expected) => {
  expect(termEvents([term], role).filter(e => e.isDeadline).map(e => e.title)).toEqual(expected);
});

it('uses the campus date and limits classes to the teaching period', () => {
  expect(dateKey('2026-11-25T22:30:00Z')).toBe('2026-11-26');
  expect(dayClasses('1900-01-01', schedule, term)).toEqual([]);
  expect(dayClasses(today, schedule, term)).toHaveLength(1);
});

it('keeps busy days concise until the user expands the agenda', () => {
  const terms = Array.from({ length: 5 }, (_, index) => ({
    _id: `term-${index}`,
    academicYear: `202${index}/202${index + 1}`,
    season: `Term ${index + 1}`,
    dates: { advisingDeadline: today, normalSwapDeadline: today },
  }));
  render(
    <MemoryRouter>
      <DashboardCalendar
        role="coordinator"
        data={{ terms, schedule: null, scheduleTerm: null, summary: null, loading: false, errors: [] }}
      />
    </MemoryRouter>,
  );

  expect(screen.getAllByRole('listitem')).toHaveLength(3);
  const toggle = screen.getByRole('button', { name: 'View all 10 events' });
  fireEvent.click(toggle);
  expect(screen.getAllByRole('listitem')).toHaveLength(10);
  expect(toggle.getAttribute('aria-expanded')).toBe('true');
  fireEvent.click(toggle);
  expect(screen.getAllByRole('listitem')).toHaveLength(3);
});

it.each(['normal-student', 'advising-student', 'advisor', 'coordinator', 'administrator'])(
  'advances the calendar by one day from the clock for %s',
  role => {
    const selectedDate = new Date(`${today}T12:00:00Z`);
    const nextDate = new Date(selectedDate.getTime() + 86400000);
    const nextDayLabel = nextDate.toLocaleDateString('en-GB', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      timeZone: 'UTC',
    });
    const expectedHeading = nextDate.toLocaleDateString('en-GB', {
      weekday: 'long',
      day: 'numeric',
      month: 'short',
      timeZone: 'UTC',
    });

    render(
      <MemoryRouter>
        <DashboardCalendar
          role={role}
          data={{ terms: [], schedule: null, scheduleTerm: null, summary: null, loading: false, errors: [] }}
        />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: `Next day: ${nextDayLabel}` }));
    expect(screen.getByRole('heading', { level: 3 }).textContent).toBe(expectedHeading);
  },
);

it('switches month, returns to today and updates a student schedule on focus', async () => {
  termService.getTerms.mockResolvedValue({ data: [term] });
  getMyWeeklySchedule.mockResolvedValueOnce({ schedule }).mockResolvedValue({ schedule: null });
  render(<MemoryRouter><Calendar role="normal-student" /></MemoryRouter>);
  await screen.findByText('Networks');
  fireEvent.click(screen.getByLabelText('Next week'));
  expect(screen.queryByText('Networks')).toBeNull();
  fireEvent.click(screen.getByLabelText('Show full month'));
  fireEvent.click(screen.getByLabelText('Next month'));
  expect(screen.queryByText('Networks')).toBeNull();
  fireEvent.click(screen.getByText('Today'));
  await screen.findByText('Networks');
  fireEvent.focus(window);
  await screen.findByText('Group swap deadline', { selector: 'li strong' });
  await vi.waitFor(() => expect(screen.queryByText('Networks')).toBeNull());
  expect(apiClient.get).not.toHaveBeenCalled();
});

it('shows the advisor workload from the account-scoped reminder endpoint', async () => {
  termService.getTerms.mockResolvedValue({ data: [term] });
  apiClient.get.mockResolvedValue({ data: { data: { term, openScheduleCount: 2, link: '/advisor/students?openOnly=true' } } });
  render(<MemoryRouter><Calendar role="advisor" /></MemoryRouter>);
  await screen.findByText(/2 open schedules/);
  expect(screen.getByText('View open schedules').getAttribute('href')).toContain('openOnly=true');
  expect(getMyWeeklySchedule).not.toHaveBeenCalled();
});
