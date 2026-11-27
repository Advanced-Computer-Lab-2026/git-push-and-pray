import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter } from 'react-router-dom';
import AssignAdvisor from './AssignAdvisor';
import { listStudents, assignAdvisor } from '../services/studentService';
import { listAdvisors } from '../services/advisorService';

vi.mock('../services/studentService', () => ({
  listStudents: vi.fn(),
  assignAdvisor: vi.fn(),
}));
vi.mock('../services/advisorService', () => ({
  listAdvisors: vi.fn(),
}));

// Shape returned by GET /api/students (flat directory records)
const advisingStudent = {
  id: 'profile-1',
  fullName: 'Ahmed Hassan',
  email: 'ahmed.hassan@student.guc.edu.eg',
  studentId: '52-10001',
  studentType: 'Advising Student',
  major: 'CS',
  currentSemester: 5,
  advisorId: null,
  assignedAdvisor: null,
};
const normalStudent = {
  ...advisingStudent,
  id: 'profile-2',
  fullName: 'Seif Ashraf',
  email: 'seif.ashraf@student.guc.edu.eg',
  studentId: '58-20001',
  studentType: 'Normal Student',
};
const advisors = [
  { _id: 'adv-1', fullName: 'Mona Adel', email: 'seed.advisor1@guc.edu.eg', advisingStatus: 'active', accountStatus: 'active' },
  { _id: 'adv-2', fullName: 'Removed Advisor', email: 'removed@guc.edu.eg', advisingStatus: 'removed', accountStatus: 'active' },
  { _id: 'adv-3', fullName: 'Inactive Advisor', email: 'inactive@guc.edu.eg', advisingStatus: 'active', accountStatus: 'inactive' },
];

const renderPage = () => render(<MemoryRouter><AssignAdvisor /></MemoryRouter>);
const openStudentPicker = async () => {
  const picker = await screen.findByRole('combobox', { name: 'Student' });
  await waitFor(() => expect(picker).toBeEnabled());
  fireEvent.focus(picker);
  return picker;
};

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('Assign advisor (Req 14)', () => {
  it('requests and lists advising students only, never normal students', async () => {
    listStudents.mockResolvedValue({ data: [advisingStudent, normalStudent] });
    listAdvisors.mockResolvedValue({ data: advisors });
    renderPage();

    const picker = await openStudentPicker();
    fireEvent.change(picker, { target: { value: '52-10001' } });
    const results = screen.getByRole('listbox', { name: 'Student' });
    expect(within(results).getByRole('option', { name: /Ahmed Hassan.*52-10001/ })).toBeInTheDocument();
    expect(listStudents).toHaveBeenCalledWith({ studentType: 'advising-student' });
    expect(screen.queryByText(/Seif Ashraf/)).not.toBeInTheDocument();
    expect(within(screen.getByRole('table')).getByText('Ahmed Hassan')).toBeInTheDocument();
  });

  it('offers only active advisors', async () => {
    listStudents.mockResolvedValue({ data: [advisingStudent] });
    listAdvisors.mockResolvedValue({ data: advisors });
    renderPage();

    await openStudentPicker();
    fireEvent.click(screen.getByRole('option', { name: /Ahmed Hassan/ }));
    fireEvent.focus(screen.getByRole('combobox', { name: 'Advisor' }));
    const options = within(screen.getByRole('listbox', { name: 'Advisor' })).getAllByRole('option').map((option) => option.textContent);
    expect(options.some((text) => text.includes('Mona Adel'))).toBe(true);
    expect(options.some((text) => text.includes('Removed Advisor'))).toBe(false);
    expect(options.some((text) => text.includes('Inactive Advisor'))).toBe(false);
  });

  it('assigns the selected advising student by profile id and shows the API error when rejected', async () => {
    listStudents.mockResolvedValue({ data: [advisingStudent] });
    listAdvisors.mockResolvedValue({ data: advisors });
    assignAdvisor.mockRejectedValue({ response: { data: { message: 'Advisors can only be assigned to advising students.' } } });
    renderPage();

    const studentPicker = await openStudentPicker();
    fireEvent.change(studentPicker, { target: { value: 'ahmed.hassan@student.guc.edu.eg' } });
    fireEvent.keyDown(studentPicker, { key: 'ArrowDown' });
    fireEvent.keyDown(studentPicker, { key: 'Enter' });
    const advisorPicker = screen.getByRole('combobox', { name: 'Advisor' });
    fireEvent.focus(advisorPicker);
    fireEvent.change(advisorPicker, { target: { value: 'seed.advisor1' } });
    fireEvent.keyDown(advisorPicker, { key: 'ArrowDown' });
    fireEvent.keyDown(advisorPicker, { key: 'Enter' });
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: /Assign Advisor/ }));

    await waitFor(() => expect(assignAdvisor).toHaveBeenCalledWith('profile-1', {
      advisorId: 'adv-1',
      advisorEmail: 'seed.advisor1@guc.edu.eg',
    }));
    expect(await screen.findByText('Advisors can only be assigned to advising students.')).toBeInTheDocument();
  });

  it('filters the directory and student picker from the directory toolbar', async () => {
    const assignedStudent = { ...advisingStudent, id: 'profile-3', fullName: 'Assigned Student', studentId: '52-10003', advisorId: 'adv-1' };
    listStudents.mockResolvedValue({ data: [advisingStudent, assignedStudent] });
    listAdvisors.mockResolvedValue({ data: advisors });
    renderPage();

    const picker = await openStudentPicker();
    const directory = within(screen.getByRole('region', { name: 'Advising students' }));
    fireEvent.change(directory.getByRole('combobox', { name: 'Assignment status' }), { target: { value: 'unassigned' } });
    expect(within(screen.getByRole('table')).queryByText('Assigned Student')).not.toBeInTheDocument();
    expect(within(screen.getByRole('listbox', { name: 'Student' })).queryByRole('option', { name: /Assigned Student/ })).not.toBeInTheDocument();
    fireEvent.keyDown(picker, { key: 'Escape' });
    expect(picker).toHaveAttribute('aria-expanded', 'false');
  });
});
