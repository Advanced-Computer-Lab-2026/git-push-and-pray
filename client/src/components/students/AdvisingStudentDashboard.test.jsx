import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import AdvisingStudentDashboard from './AdvisingStudentDashboard';
import { getStudentProfile } from '../../services/studentService';

vi.mock('../../services/studentService', () => ({
  getStudentProfile: vi.fn(),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('AdvisingStudentDashboard (Requirement 15)', () => {
  const studentWithAdvisor = {
    id: 'student-1',
    fullName: 'Ahmed Farouk',
    email: 'ahmed.farouk@student.guc.edu.eg',
    studentId: '58-12345',
    studentType: 'Advising Student',
    major: 'Computer Science',
    currentSemester: 4,
    academicStanding: 'Good Standing',
    workflowStatus: 'Draft',
    accountStatus: 'active',
    assignedAdvisor: {
      id: 'adv-1',
      name: 'Dr. Tamer Mostafa',
      fullName: 'Dr. Tamer Mostafa',
      email: 'tamer.mostafa@guc.edu.eg',
    },
  };

  const studentWithoutAdvisor = {
    id: 'student-2',
    fullName: 'Laila Nabil',
    email: 'laila.nabil@student.guc.edu.eg',
    studentId: '58-54321',
    studentType: 'Advising Student',
    major: 'Digital Media Engineering and Technology',
    currentSemester: 3,
    academicStanding: 'Probation',
    workflowStatus: 'Pending Review',
    accountStatus: 'active',
    assignedAdvisor: null,
    advisor: null,
  };

  it('displays "Assigned Advisor: [Name] ([Email])" when an advisor is assigned', async () => {
    getStudentProfile.mockResolvedValue({ data: studentWithAdvisor });

    render(<AdvisingStudentDashboard />);

    expect(await screen.findByText('Student Dashboard')).toBeInTheDocument();
    expect(
      screen.getByText('Assigned Advisor: Dr. Tamer Mostafa (tamer.mostafa@guc.edu.eg)')
    ).toBeInTheDocument();

    const contactLink = screen.getByRole('link', { name: /Email advisor Dr. Tamer Mostafa/i });
    expect(contactLink).toHaveAttribute('href', 'mailto:tamer.mostafa@guc.edu.eg');
  });

  it('gracefully displays "No advisor assigned yet" when the advisor field is null', async () => {
    getStudentProfile.mockResolvedValue({ data: studentWithoutAdvisor });

    render(<AdvisingStudentDashboard />);

    expect(await screen.findByText('Student Dashboard')).toBeInTheDocument();
    expect(screen.getByText('No advisor assigned yet')).toBeInTheDocument();
    expect(screen.queryByText(/Assigned Advisor:/i)).not.toBeInTheDocument();
  });

  it('renders student academic details alongside the advisor section', async () => {
    getStudentProfile.mockResolvedValue({ data: studentWithAdvisor });

    render(<AdvisingStudentDashboard />);

    await screen.findByText('Student Dashboard');
    expect(screen.getByText('58-12345')).toBeInTheDocument();
    expect(screen.getByText('Computer Science')).toBeInTheDocument();
    expect(screen.getByText('Semester 4')).toBeInTheDocument();
    expect(screen.getByText('Good Standing')).toBeInTheDocument();
  });

  it('handles loading state properly', () => {
    getStudentProfile.mockReturnValue(new Promise(() => {}));

    render(<AdvisingStudentDashboard initialLoading={true} />);

    expect(screen.getByRole('status')).toHaveTextContent('Loading student dashboard…');
  });

  it('displays an error alert and allows retry when profile fetch fails', async () => {
    getStudentProfile.mockRejectedValueOnce(new Error('Network error'));

    render(<AdvisingStudentDashboard />);

    expect(await screen.findByRole('alert')).toHaveTextContent('Unable to load student profile.');

    getStudentProfile.mockResolvedValueOnce({ data: studentWithAdvisor });
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

    expect(await screen.findByText('Assigned Advisor: Dr. Tamer Mostafa (tamer.mostafa@guc.edu.eg)')).toBeInTheDocument();
  });
});
