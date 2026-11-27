import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render as rtlRender, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import StudentDirectory from './StudentDirectory';
import AdvisorStudentDetails from '../../pages/AdvisorStudentDetails';

// StudentDirectory reads ?openOnly= via useSearchParams, so it needs a router.
const render = (ui) => rtlRender(<MemoryRouter>{ui}</MemoryRouter>);
import { getStudentById, getStudents, setStudentAccountStatus } from '../../services/studentService';

vi.mock('../../services/studentService', () => ({
  getStudents: vi.fn(),
  getStudentById: vi.fn(),
  setStudentAccountStatus: vi.fn(),
}));

const students = [
  {
    id: 'student-1',
    fullName: 'Mariam Hassan',
    email: 'mariam.hassan@student.guc.edu.eg',
    studentId: '64-12345',
    studentType: 'Normal Student',
    advisorId: null,
    major: 'Computer Science',
    currentSemester: 6,
    advisor: null,
    workflowStatus: 'Schedule Assigned',
    blockingStep: 'None',
    academicStanding: 'Good Standing',
    accountStatus: 'active',
    lastUpdatedAt: '2026-09-21T12:30:00.000Z',
  },
  {
    id: 'student-2',
    fullName: 'Omar Adel',
    email: 'omar.adel@student.guc.edu.eg',
    studentId: '65-54321',
    studentType: 'Advising Student',
    advisorId: 'advisor-1',
    major: 'Digital Media Engineering and Technology',
    currentSemester: 4,
    advisor: 'Dr. Salma Youssef',
    workflowStatus: 'Ready for Student Review',
    blockingStep: 'Student review',
    academicStanding: 'Probation',
    accountStatus: 'inactive',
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
    expect(screen.getByRole('cell', { name: 'Normal Student' })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: 'Computer Science' })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: '6' })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: 'Dr. Salma Youssef' })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: 'Schedule Assigned' })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: 'None' })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: new Date(students[0].lastUpdatedAt).toLocaleString() })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: 'Ready for Student Review' })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: 'Student review' })).toBeInTheDocument();
    // Normal students have no advisor: their advisor cell is blank (Reqs 4, 6, 14).
    const mariamRow = screen.getByRole('button', { name: 'View details for Mariam Hassan' }).closest('tr');
    expect(within(mariamRow).getAllByRole('cell')[6]).toHaveTextContent(/^$/);
    expect(screen.getByText('Omar Adel')).toBeInTheDocument();
    expect(screen.getByText('65-54321')).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: 'Advising Student' })).toBeInTheDocument();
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

    expect(screen.getByText('No students match your search or filters.')).toBeInTheDocument();
  });

  it('shows a visible error when the student request fails', async () => {
    getStudents.mockRejectedValue(new Error('Request failed'));

    render(<StudentDirectory />);

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Unable to load students.');
    });
  });

  it.each([
    ['Student type', 'Normal Student', 'Mariam Hassan'],
    ['Assigned advisor', 'advisor-1', 'Omar Adel'],
    ['Major', 'Digital Media Engineering and Technology', 'Omar Adel'],
    ['Current semester', '4', 'Omar Adel'],
    ['Academic standing', 'Probation', 'Omar Adel'],
    ['Workflow status', 'Schedule Assigned', 'Mariam Hassan'],
    ['Blocking step', 'Student review', 'Omar Adel'],
    ['Account status', 'inactive', 'Omar Adel'],
  ])('filters results by %s', async (field, value, match) => {
    getStudents.mockResolvedValue({ data: students });

    render(<StudentDirectory />);
    await screen.findByText('Mariam Hassan');
    const filterName = `Filter by ${field}`;
    if (!screen.queryByRole('combobox', { name: filterName })) {
      fireEvent.click(screen.getByRole('button', { name: 'More filters' }));
    }
    fireEvent.change(screen.getByRole('combobox', { name: `Filter by ${field}` }), {
      target: { value },
    });

    expect(screen.getByText(match)).toBeInTheDocument();
    expect(screen.getAllByRole('row')).toHaveLength(2);
    expect(screen.queryByText(match === 'Mariam Hassan' ? 'Omar Adel' : 'Mariam Hassan')).not.toBeInTheDocument();
  });

  it('combines search and multiple filters with AND semantics', async () => {
    getStudents.mockResolvedValue({ data: students });

    render(<StudentDirectory />);
    await screen.findByText('Mariam Hassan');
    fireEvent.change(screen.getByRole('searchbox', { name: /search students/i }), {
      target: { value: 'student.guc.edu.eg' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'More filters' }));
    fireEvent.change(screen.getByRole('combobox', { name: 'Filter by Student type' }), {
      target: { value: 'Normal Student' },
    });
    fireEvent.change(screen.getByRole('combobox', { name: 'Filter by Current semester' }), {
      target: { value: '6' },
    });
    fireEvent.change(screen.getByRole('combobox', { name: 'Filter by Account status' }), {
      target: { value: 'active' },
    });

    expect(screen.getByText('Mariam Hassan')).toBeInTheDocument();
    expect(screen.queryByText('Omar Adel')).not.toBeInTheDocument();
  });

  it('shows active filter count and resets search and filters together', async () => {
    getStudents.mockResolvedValue({ data: students });

    render(<StudentDirectory />);
    await screen.findByText('Mariam Hassan');
    fireEvent.change(screen.getByRole('searchbox', { name: /search students/i }), {
      target: { value: 'Mariam' },
    });
    fireEvent.change(screen.getByRole('combobox', { name: 'Filter by Student type' }), {
      target: { value: 'Normal Student' },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Clear all (2)' }));

    expect(screen.queryByRole('button', { name: /clear all/i })).not.toBeInTheDocument();
    expect(screen.getByText('Mariam Hassan')).toBeInTheDocument();
    expect(screen.getByText('Omar Adel')).toBeInTheDocument();
  });

  it('opens the selected student detail view and closes it', async () => {
    getStudents.mockResolvedValue({ data: students });

    render(<StudentDirectory canChangeAccountStatus />);
    await screen.findByText('Mariam Hassan');
    fireEvent.click(screen.getByRole('button', { name: 'View details for Mariam Hassan' }));

    const details = screen.getByRole('dialog', { name: 'Mariam Hassan' });
    expect(within(details).getByText('mariam.hassan@student.guc.edu.eg')).toBeInTheDocument();
    expect(within(details).getByText('Good Standing')).toBeInTheDocument();
    expect(within(details).getByText('active')).toBeInTheDocument();
    expect(within(details).queryByText('Assigned advisor')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Close modal' }));
    expect(screen.queryByRole('dialog', { name: 'Mariam Hassan' })).not.toBeInTheDocument();
  });

  it.each([
    ['active', 'inactive', 'Deactivate account'],
    ['inactive', 'active', 'Activate account'],
  ])('can change an account from %s to %s without removing the student', async (initialStatus, nextStatus, action) => {
    const student = { ...students[0], accountStatus: initialStatus };
    getStudents.mockResolvedValue({ data: [student] });
    setStudentAccountStatus.mockResolvedValue({ ...student, accountStatus: nextStatus });

    render(<StudentDirectory canChangeAccountStatus />);
    await screen.findByText('Mariam Hassan');
    fireEvent.click(screen.getByRole('button', { name: 'View details for Mariam Hassan' }));
    fireEvent.click(screen.getByRole('button', { name: action }));
    if (nextStatus === 'inactive') {
      fireEvent.click(screen.getByRole('button', { name: 'Confirm deactivation' }));
    }

    await waitFor(() => {
      expect(setStudentAccountStatus).toHaveBeenCalledWith(student.id, nextStatus);
    });
    expect(await screen.findAllByText(nextStatus, { selector: '.student-account-status' })).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'View details for Mariam Hassan' })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: nextStatus })).toBeInTheDocument();
  });

  it('keeps the account status and student visible when the update fails', async () => {
    getStudents.mockResolvedValue({ data: [students[0]] });
    setStudentAccountStatus.mockRejectedValue(new Error('Update failed'));

    render(<StudentDirectory canChangeAccountStatus />);
    await screen.findByText('Mariam Hassan');
    fireEvent.click(screen.getByRole('button', { name: 'View details for Mariam Hassan' }));
    fireEvent.click(screen.getByRole('button', { name: 'Deactivate account' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm deactivation' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Unable to update account status.');
    expect(screen.getAllByText('active', { selector: '.student-account-status' })).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'View details for Mariam Hassan' })).toBeInTheDocument();
  });

  it('opens an advising student profile page and restores the directory search on return', async () => {
    getStudents.mockResolvedValue({ data: students });
    getStudentById.mockResolvedValue({ data: students[1] });

    rtlRender(<MemoryRouter initialEntries={['/students']}>
      <Routes>
        <Route path="/students" element={<StudentDirectory />} />
        <Route path="/students/:studentId" element={<AdvisorStudentDetails directory />} />
      </Routes>
    </MemoryRouter>);
    await screen.findByRole('link', { name: 'Omar Adel' });
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Omar' } });
    fireEvent.click(screen.getByRole('link', { name: 'Omar Adel' }));

    await screen.findByRole('heading', { name: 'Omar Adel' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByText('Dr. Salma Youssef')).toBeInTheDocument();
    expect(getStudentById).toHaveBeenCalledWith('student-2');
    fireEvent.click(screen.getByRole('button', { name: 'Back to students' }));
    await screen.findByRole('link', { name: 'Omar Adel' });
    expect(screen.getByRole('searchbox')).toHaveValue('Omar');
    expect(screen.queryByText('Mariam Hassan')).not.toBeInTheDocument();
  });

  it('the Unassigned advisor filter lists advising students without an advisor, never normal students', async () => {
    const unassigned = { ...students[1], id: 'student-3', fullName: 'Nour Ibrahim', studentId: '58-10004', advisorId: null, advisor: null };
    getStudents.mockResolvedValue({ data: [...students, unassigned] });

    render(<StudentDirectory />);
    await screen.findByText('Nour Ibrahim');
    fireEvent.change(screen.getByRole('combobox', { name: 'Filter by Assigned advisor' }), {
      target: { value: '__unassigned__' },
    });

    expect(screen.getByText('Nour Ibrahim')).toBeInTheDocument();
    expect(screen.queryByText('Mariam Hassan')).not.toBeInTheDocument();
    expect(screen.queryByText('Omar Adel')).not.toBeInTheDocument();
  });

  it('cancels account deactivation without changing status', async () => {
    getStudents.mockResolvedValue({ data: [students[0]] });

    render(<StudentDirectory canChangeAccountStatus />);
    await screen.findByText('Mariam Hassan');
    fireEvent.click(screen.getByRole('button', { name: 'View details for Mariam Hassan' }));
    fireEvent.click(screen.getByRole('button', { name: 'Deactivate account' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(setStudentAccountStatus).not.toHaveBeenCalled();
    expect(screen.getAllByText('active', { selector: '.student-account-status' })).toHaveLength(2);
  });

  it('visually distinguishes the inactive account status in the directory', async () => {
    getStudents.mockResolvedValue({ data: [{ ...students[1], accountStatus: 'inactive' }] });

    render(<StudentDirectory />);

    const status = await screen.findByText('inactive', { selector: '.student-account-status' });
    expect(status).toHaveClass('student-account-status-inactive');
  });
});
