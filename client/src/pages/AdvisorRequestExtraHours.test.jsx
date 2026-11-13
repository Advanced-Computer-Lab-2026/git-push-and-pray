import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import AdvisorRequestExtraHours from './AdvisorRequestExtraHours';
import {
  getStudentExtraHoursEligibility,
  submitExtraHoursRequest,
} from '../services/extraHoursRequestService';

vi.mock('../services/extraHoursRequestService', () => ({
  getStudentExtraHoursEligibility: vi.fn(),
  submitExtraHoursRequest: vi.fn(),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const mockStudentGoodStanding = {
  student: {
    studentId: '49-10010',
    fullName: 'Youssef El-Sayed',
    email: 'youssef.elsayed@student.guc.edu.eg',
    major: 'MET CS',
    currentSemester: 5,
    gpa: 1.85,
    academicStanding: 'Good Standing',
    enrollmentStatus: 'Undergraduate',
  },
  eligibility: {
    gpa: 1.85,
    academicStanding: 'Good Standing',
    isProbation: false,
    currentSemester: 5,
    standardAllowance: 30,
    isGraduatingWithinOneYear: false,
    maxAllowedExtraHours: 3,
    maxPossibleTotalHours: 34,
  },
  pricing: {
    repeatedPricePerHour: 1000,
    newPricePerHour: 800,
  },
  candidateCourses: [
    {
      courseCode: 'CSEN 501',
      courseTitle: 'Database Systems',
      creditHours: 3,
      isRepeated: true,
    },
  ],
};

const mockStudentGraduating = {
  student: {
    studentId: '49-20020',
    fullName: 'Mariam Adel',
    email: 'mariam.adel@student.guc.edu.eg',
    major: 'DMET',
    currentSemester: 8,
    gpa: 2.2,
    academicStanding: 'Good Standing',
    enrollmentStatus: 'Undergraduate',
  },
  eligibility: {
    gpa: 2.2,
    academicStanding: 'Good Standing',
    isProbation: false,
    currentSemester: 8,
    standardAllowance: 24,
    isGraduatingWithinOneYear: true,
    maxAllowedExtraHours: 10,
    maxPossibleTotalHours: 34,
  },
  pricing: {
    repeatedPricePerHour: 1000,
    newPricePerHour: 800,
  },
  candidateCourses: [],
};

const mockStudentProbation = {
  student: {
    studentId: '49-30030',
    fullName: 'Tarek Hamed',
    email: 'tarek.hamed@student.guc.edu.eg',
    major: 'IET Networks',
    currentSemester: 6,
    gpa: 3.82,
    academicStanding: 'Probation',
    enrollmentStatus: 'Undergraduate',
  },
  eligibility: {
    gpa: 3.82,
    academicStanding: 'Probation',
    isProbation: true,
    currentSemester: 6,
    standardAllowance: 23,
    isGraduatingWithinOneYear: false,
    maxAllowedExtraHours: 0,
    maxPossibleTotalHours: 23,
  },
  pricing: {
    repeatedPricePerHour: 1000,
    newPricePerHour: 800,
  },
  candidateCourses: [],
};

function renderComponent(studentId = '49-10010') {
  return render(
    <MemoryRouter initialEntries={[`/extra-hours/request/${studentId}`]}>
      <Routes>
        <Route path="/extra-hours/request/:studentId" element={<AdvisorRequestExtraHours />} />
        <Route path="/extra-hours/request" element={<AdvisorRequestExtraHours />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('AdvisorRequestExtraHours (Req 83)', () => {
  it('loads student data, displays allowances and baseline rules for non-graduating student', async () => {
    getStudentExtraHoursEligibility.mockResolvedValue(mockStudentGoodStanding);

    renderComponent('49-10010');

    expect(await screen.findByText('Youssef El-Sayed')).toBeInTheDocument();
    expect(screen.getAllByText(/30\s*hrs/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/\+3\s*hrs/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/34\s*hrs/).length).toBeGreaterThan(0);
    expect(screen.getByText('Good Standing')).toBeInTheDocument();
    expect(screen.getByText(/CSEN 501/)).toBeInTheDocument();
  });

  it('calculates itemized pricing for repeated (EGP 1000/hr) and new courses (EGP 800/hr)', async () => {
    getStudentExtraHoursEligibility.mockResolvedValue(mockStudentGoodStanding);

    renderComponent('49-10010');

    expect(await screen.findByText('Youssef El-Sayed')).toBeInTheDocument();

    // The first row was prefilled from candidates with CSEN 501 (3 hrs, repeated)
    expect(screen.getByDisplayValue('CSEN 501')).toBeInTheDocument();
    // 3 hrs * 1000 = EGP 3,000
    expect(screen.getAllByText(/EGP 3,000/).length).toBeGreaterThan(0);

    // Switch to New course
    const newRadios = screen.getAllByLabelText('New');
    fireEvent.click(newRadios[0]);

    // 3 hrs * 800 = EGP 2,400 (appears in row and total cost)
    await waitFor(() => {
      expect(screen.getAllByText(/EGP 2,400/).length).toBeGreaterThan(0);
    });
  });

  it('updates extra-hours limit when toggling graduating within one year', async () => {
    getStudentExtraHoursEligibility.mockResolvedValue({
      ...mockStudentGoodStanding,
      eligibility: {
        ...mockStudentGoodStanding.eligibility,
        standardAllowance: 24,
        isGraduatingWithinOneYear: false,
      },
    });

    renderComponent('49-10010');

    expect(await screen.findByText('Youssef El-Sayed')).toBeInTheDocument();
    const gradCheckbox = screen.getByLabelText(/Student is graduating within one academic year/);
    expect(gradCheckbox).not.toBeChecked();
    expect(screen.getByText('+3 hrs')).toBeInTheDocument();

    // Toggle to graduating
    fireEvent.click(gradCheckbox);
    expect(gradCheckbox).toBeChecked();
    // Headroom is 34 - 24 = 10 hrs
    expect(screen.getByText('+10 hrs')).toBeInTheDocument();
  });

  it('blocks extra-hours request completely for probation student', async () => {
    getStudentExtraHoursEligibility.mockResolvedValue(mockStudentProbation);

    renderComponent('49-30030');

    expect(await screen.findByText('Tarek Hamed')).toBeInTheDocument();
    expect(screen.getAllByText('Academic Probation').length).toBeGreaterThan(0);
    expect(
      screen.getByText(/Students with academic standing on Probation.*cannot receive extra credit hours/i),
    ).toBeInTheDocument();

    // Submit button should be disabled or absent
    const submitBtn = screen.getByRole('button', { name: /Submit Extra-Hours Request/i });
    expect(submitBtn).toBeDisabled();
  });

  it('validates against exceeding non-graduating limit of 3 extra credit hours', async () => {
    getStudentExtraHoursEligibility.mockResolvedValue(mockStudentGoodStanding);

    renderComponent('49-10010');

    expect(await screen.findByText('Youssef El-Sayed')).toBeInTheDocument();

    // Select 4 credit hours (exceeds non-graduating limit of 3)
    const select = screen.getByDisplayValue('3 hrs');
    fireEvent.change(select, { target: { value: '4' } });

    expect(
      await screen.findByText(/Non-graduating students may request at most 3 extra credit hours/i),
    ).toBeInTheDocument();

    const submitBtn = screen.getByRole('button', { name: /Submit Extra-Hours Request/i });
    expect(submitBtn).toBeDisabled();
  });

  it('submits extra-hours request successfully with itemized courses and note', async () => {
    getStudentExtraHoursEligibility.mockResolvedValue(mockStudentGraduating);
    submitExtraHoursRequest.mockResolvedValue({
      id: 'req-83001',
      totalRequestedHours: 6,
      totalCost: 5200,
      coordinatorDecision: 'Pending',
    });

    renderComponent('49-20020');

    expect(await screen.findByText('Mariam Adel')).toBeInTheDocument();

    // First course row: enter code CSEN 801
    const codeInputs = screen.getAllByPlaceholderText('e.g. CSEN 701');
    fireEvent.change(codeInputs[0], { target: { value: 'CSEN 801' } });

    // Add note
    const noteArea = screen.getByPlaceholderText(/Explain academic rationale/i);
    fireEvent.change(noteArea, { target: { value: 'Graduating student needs extra elective.' } });

    const submitBtn = screen.getByRole('button', { name: /Submit Extra-Hours Request/i });
    expect(submitBtn).not.toBeDisabled();
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(submitExtraHoursRequest).toHaveBeenCalledWith(
        '49-20020',
        expect.objectContaining({
          courses: expect.arrayContaining([
            expect.objectContaining({
              courseCode: 'CSEN 801',
            }),
          ]),
          isGraduatingWithinOneYear: true,
          advisorNote: 'Graduating student needs extra elective.',
        }),
      );
    });

    expect(await screen.findByText(/Extra-Hours Request Submitted Successfully!/i)).toBeInTheDocument();
  });

  it('has reversible back navigation link', async () => {
    getStudentExtraHoursEligibility.mockResolvedValue(mockStudentGoodStanding);

    renderComponent('49-10010');

    expect(await screen.findByText('Youssef El-Sayed')).toBeInTheDocument();
    const backLink = screen.getByText(/Back to student details/i);
    expect(backLink).toBeInTheDocument();
    expect(backLink.getAttribute('href')).toBe('/advisor/students/49-10010');
  });
});
