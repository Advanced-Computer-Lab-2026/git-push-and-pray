// Req 31: the weekly calendar with days off, and a friendly empty state instead of an error or blank page.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter } from 'react-router-dom';
import WeeklySchedulePage from './WeeklySchedulePage';
import { getMyWeeklySchedule, getStudentWeeklySchedule } from '../services/weeklyScheduleService';
import { useAuth } from '../context/AuthContext';

vi.mock('../context/AuthContext', () => ({ useAuth: vi.fn() }));
vi.mock('../services/weeklyScheduleService', () => ({
  getMyWeeklySchedule: vi.fn(),
  getStudentWeeklySchedule: vi.fn(),
  searchStudentsForSchedule: vi.fn().mockResolvedValue([]),
}));

const STUDENT = { _id: 'p1', studentId: '58-20001', fullName: 'Seif Ashraf', studentType: 'Normal Student', major: 'CS', currentSemester: 5 };
const DAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
const SCHEDULE = {
  term: { season: 'Spring', academicYear: '2026/2027' },
  groupNumber: '1',
  status: 'Processed',
  totalCreditHours: 6,
  courses: [{ courseCode: 'CSEN 501', courseName: 'Databases I', creditHours: 6 }],
  week: DAYS.map((day) => ({
    day,
    dayOff: day !== 'Sunday',
    sessions: day === 'Sunday'
      ? [{ courseCode: 'CSEN 501', courseName: 'Databases I', type: 'lecture', groupNumber: 'L1', startTime: '10:15', endTime: '11:45', room: 'H.CSEN501.L1' }]
      : [],
  })),
  daysOff: DAYS.filter((day) => day !== 'Sunday'),
};

const renderAs = (role, url = '/schedules') => {
  useAuth.mockReturnValue({ user: { id: 'u1', role } });
  return render(<MemoryRouter initialEntries={[url]}><WeeklySchedulePage /></MemoryRouter>);
};

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('Weekly schedule (Req 31)', () => {
  it('shows a normal student their weekly calendar with the days off', async () => {
    getMyWeeklySchedule.mockResolvedValue({ student: STUDENT, schedule: SCHEDULE });
    renderAs('normal-student');

    expect(await screen.findByText('Days off: Saturday, Monday, Tuesday, Wednesday, Thursday, Friday')).toBeInTheDocument();
    expect(screen.getAllByText('Day off')).toHaveLength(6);
    expect(screen.getAllByText('CSEN 501').length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Print schedule' })).toHaveTextContent(/^$/);
    expect(screen.getByRole('button', { name: 'Download PDF' })).toHaveTextContent(/^$/);
  });

  it('puts standard and custom slots in time order and aligns each session with its day and slot', async () => {
    const sunday = SCHEDULE.week[1];
    const custom = { ...sunday.sessions[0], courseCode: 'CSEN 502', courseName: 'Networks', startTime: '09:00', endTime: '10:30' };
    getMyWeeklySchedule.mockResolvedValue({ student: STUDENT, schedule: {
      ...SCHEDULE,
      week: SCHEDULE.week.map(day => day === sunday ? { ...day, sessions: [...day.sessions, custom] } : day),
    } });
    renderAs('normal-student');

    const table = await screen.findByRole('table', { name: 'Class times by day' });
    const columns = within(table).getAllByRole('columnheader');
    expect(columns.map(column => column.textContent)).toEqual([
      'Day', 'Slot 108:30 – 10:00', 'Custom slot09:00 – 10:30', 'Slot 210:15 – 11:45',
      'Slot 312:00 – 13:30', 'Slot 413:45 – 15:15', 'Slot 515:45 – 17:15',
    ]);
    const sundayRow = within(table).getByRole('rowheader', { name: /Sunday/ }).closest('tr');
    expect(within(sundayRow).getAllByRole('cell')[1]).toHaveTextContent('Networks');
    expect(within(sundayRow).getAllByRole('cell')[2]).toHaveTextContent('Databases I');
    const monday = within(table).getByRole('rowheader', { name: 'Monday' }).closest('tr');
    expect(within(monday).getByRole('cell')).toHaveAttribute('colspan', '6');
  });

  it('shows "No schedule available yet" to a student whose schedule is not visible yet', async () => {
    getMyWeeklySchedule.mockResolvedValue({ student: { ...STUDENT, studentType: 'Advising Student' }, schedule: null });
    renderAs('advising-student');

    expect(await screen.findByText('No schedule available yet')).toBeInTheDocument();
    expect(screen.getByText(/once it is ready for your review/)).toBeInTheDocument();
    expect(screen.queryByText(/Could not load/)).not.toBeInTheDocument();
  });

  it('marks every open interval on a teaching day, including before and after classes', async () => {
    const session = SCHEDULE.week[1].sessions[0];
    const early = { ...session, startTime: '08:30', endTime: '10:00' };
    const late = { ...session, startTime: '13:45', endTime: '15:15' };
    const overlapping = { ...session, startTime: '10:00', endTime: '11:00' };
    getMyWeeklySchedule.mockResolvedValue({ student: STUDENT, schedule: {
      ...SCHEDULE,
      week: SCHEDULE.week.map(day => {
        if (day.day === 'Sunday') return { ...day, sessions: [early, late] };
        if (day.day === 'Monday') return { ...day, dayOff: false, sessions: [early, overlapping, late] };
        return day;
      }),
    } });
    renderAs('normal-student');

    const table = await screen.findByRole('table', { name: 'Class times by day' });
    const cellsFor = day => within(within(table).getByRole('rowheader', { name: new RegExp(day) }).closest('tr')).getAllByRole('cell');
    const sunday = cellsFor('Sunday');
    const monday = cellsFor('Monday');
    // The custom 10:00–11:00 column appears before standard slot 2 on both days.
    expect(sunday[2]).toHaveTextContent('Free slot');
    expect(monday[2]).toBeEmptyDOMElement();
    expect(monday[3]).toHaveTextContent('Free slot');
    expect(sunday.at(-1)).toHaveTextContent('Free slot');
    const teachingDay = within(table).getByRole('rowheader', { name: /Sunday/ }).closest('tr');
    expect(within(teachingDay).getAllByText('Free slot')).toHaveLength(4);
    expect(cellsFor('Friday')[0]).toHaveTextContent('Day off');
  });

  it('shows staff the same empty state for a student without a schedule', async () => {
    getStudentWeeklySchedule.mockResolvedValue({ student: STUDENT, schedule: null });
    renderAs('administrator', '/schedules?student=p1');

    expect(await screen.findByText('No schedule available yet')).toBeInTheDocument();
    expect(getStudentWeeklySchedule).toHaveBeenCalledWith('p1');
  });
});
