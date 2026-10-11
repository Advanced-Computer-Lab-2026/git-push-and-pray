// Req 31: the weekly calendar with days off, and a friendly empty state instead of an error or blank page.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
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
  });

  it('shows "No schedule available yet" to a student whose schedule is not visible yet', async () => {
    getMyWeeklySchedule.mockResolvedValue({ student: { ...STUDENT, studentType: 'Advising Student' }, schedule: null });
    renderAs('advising-student');

    expect(await screen.findByRole('status')).toHaveTextContent('No schedule available yet');
    expect(screen.getByText(/once it is ready for your review/)).toBeInTheDocument();
    expect(screen.queryByText(/Could not load/)).not.toBeInTheDocument();
  });

  it('shows staff the same empty state for a student without a schedule', async () => {
    getStudentWeeklySchedule.mockResolvedValue({ student: STUDENT, schedule: null });
    renderAs('administrator', '/schedules?student=p1');

    expect(await screen.findByRole('status')).toHaveTextContent('No schedule available yet');
    expect(getStudentWeeklySchedule).toHaveBeenCalledWith('p1');
  });
});
