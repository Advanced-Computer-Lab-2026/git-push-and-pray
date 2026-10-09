import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import StudentDirectory from './StudentDirectory';
import { getStudents } from '../../services/studentService';

vi.mock('../../services/studentService', () => ({
  getStudents: vi.fn(),
}));

const students = [
  {
    id: 'student-1',
    fullName: 'Mariam Hassan',
    email: 'mariam.hassan@student.guc.edu.eg',
    studentId: '64-12345',
    studentType: 'Normal Student',
    major: 'Computer Science',
    currentSemester: 6,
    advisor: 'Dr. Salma Youssef',
    workflowStatus: 'Schedule Assigned',
    blockingStep: 'None',
    lastUpdatedAt: '2026-09-21T12:30:00.000Z',
  },
  {
    id: 'student-2',
    fullName: 'Omar Adel',
    email: 'omar.adel@student.guc.edu.eg',
    studentId: '65-54321',
    studentType: 'Advising Student',
    major: 'Digital Media Engineering and Technology',
    currentSemester: 4,
    advisor: null,
    workflowStatus: 'Ready for Student Review',
    blockingStep: 'Student review',
    lastUpdatedAt: '2026-10-01T08:15:00.000Z',
  },
];

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('StudentDirectory', () => {
  it('renders every required student field for normal and advising students', async () => {
    getStudents.mockResolvedValue({ data: students });

    render(<StudentDirectory />);
    await screen.findByRole('columnheader', { name: 'Full name' });

    for (const heading of [
      'Full name',
      'GUC email',
      'Student ID',
      'Student type',
      'Major',
      'Current semester',
      'Assigned advisor',
      'Workflow status',
      'Blocking step',
      'Last updated',
    ]) {
      expect(screen.getByRole('columnheader', { name: heading })).toBeInTheDocument();
    }

    expect(await screen.findByText('Mariam Hassan')).toBeInTheDocument();
    expect(screen.getByText('mariam.hassan@student.guc.edu.eg')).toBeInTheDocument();
    expect(screen.getByText('64-12345')).toBeInTheDocument();
    expect(screen.getByText('Normal Student')).toBeInTheDocument();
    expect(screen.getByText('Computer Science')).toBeInTheDocument();
    expect(screen.getByText('6')).toBeInTheDocument();
    expect(screen.getByText('Dr. Salma Youssef')).toBeInTheDocument();
    expect(screen.getByText('Schedule Assigned')).toBeInTheDocument();
    expect(screen.getByText('None')).toBeInTheDocument();
    expect(screen.getByText(new Date(students[0].lastUpdatedAt).toLocaleString())).toBeInTheDocument();
    expect(screen.getByText('Ready for Student Review')).toBeInTheDocument();
    expect(screen.getByText('Student review')).toBeInTheDocument();
    expect(screen.getByText('—')).toBeInTheDocument();
    expect(screen.getByText('Omar Adel')).toBeInTheDocument();
    expect(screen.getByText('65-54321')).toBeInTheDocument();
    expect(screen.getByText('Advising Student')).toBeInTheDocument();
  });

  it.each([
    ['student ID', '64-12345', 'Mariam Hassan'],
    ['full name', 'omar adel', 'Omar Adel'],
    ['GUC email', 'MARIAM.HASSAN@STUDENT.GUC.EDU.EG', 'Mariam Hassan'],
  ])('searches students by %s without case sensitivity', async (_field, query, match) => {
    getStudents.mockResolvedValue({ data: students });

    render(<StudentDirectory />);
    await screen.findByText('Mariam Hassan');

    fireEvent.change(screen.getByRole('searchbox', { name: /search students/i }), {
      target: { value: query },
    });

    expect(screen.getByText(match)).toBeInTheDocument();
    expect(screen.getAllByRole('row')).toHaveLength(2);
    expect(screen.queryByText(match === 'Mariam Hassan' ? 'Omar Adel' : 'Mariam Hassan')).not.toBeInTheDocument();
  });

  it('shows an empty state when no student matches the search', async () => {
    getStudents.mockResolvedValue({ data: students });

    render(<StudentDirectory />);
    await screen.findByText('Mariam Hassan');
    fireEvent.change(screen.getByRole('searchbox', { name: /search students/i }), {
      target: { value: 'no matching student' },
    });

    expect(screen.getByText('No students match your search.')).toBeInTheDocument();
  });

  it('shows a visible error when the student request fails', async () => {
    getStudents.mockRejectedValue(new Error('Request failed'));

    render(<StudentDirectory />);

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Unable to load students.');
    });
  });
});
