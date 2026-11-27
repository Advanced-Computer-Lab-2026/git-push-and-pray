// Req 63: Draft Course Selection (mandatory course selection + credit-hour allowance) page tests.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import DraftCourseSelection from './DraftCourseSelection';
import {
  addNonMandatoryCourse,
  getDraftCourseSelection,
  removeDraftCourse,
  selectMandatoryCourses,
} from '../services/mandatoryCourseSelectionService';

vi.mock('../services/mandatoryCourseSelectionService', () => ({
  getDraftCourseSelection: vi.fn(),
  selectMandatoryCourses: vi.fn(),
  addNonMandatoryCourse: vi.fn(),
  removeDraftCourse: vi.fn(),
}));

const BASE_PAYLOAD = {
  student: {
    id: 'sp-1',
    userId: 'u-1',
    studentId: '59-10003',
    fullName: 'Layla Amr',
    email: 'layla@student.guc.edu.eg',
    major: 'Computer Science',
    currentSemester: 8,
    gpa: 3.8,
    academicStanding: 'Probation',
  },
  term: { id: 't-1', academicYear: '2025/2026', season: 'Spring', label: 'Spring 2025/2026' },
  schedule: {
    id: 'sch-1',
    status: 'draft',
    editable: true,
    selectedCreditHours: 8,
    mandatoryCourseIds: ['c-1'],
    selectedCourses: [
      {
        courseId: 'c-1',
        offeringId: 'off-1',
        code: 'CSEN 401',
        name: 'Mandatory One',
        creditHours: 8,
        courseType: 'Core',
        isMandatory: true,
        assignedSlotsCount: 0,
      },
    ],
  },
  creditAllowance: {
    semester: 8,
    gpa: 3.8,
    academicStanding: 'Probation',
    isProbationReduced: true,
    baseAllowance: 24,
    standardAllowance: 18,
    approvedExtraHours: 0,
    maxAllowedHours: 18,
    mandatoryHours: 8,
    nonMandatoryHours: 0,
    bachelorProjectHours: 0,
    totalSelectedHours: 8,
    remainingHours: 10,
    mandatoryConsumedAllAllowed: false,
    canAddNonMandatory: false,
    blockReason: 'Mandatory courses must be selected before adding other non-mandatory courses.',
  },
  bachelorProject: null,
  mandatoryCandidates: [
    {
      courseId: 'c-1',
      code: 'CSEN 401',
      name: 'Mandatory One',
      creditHours: 8,
      courseType: 'Core',
      mandatoryReasons: ['failed'],
      selected: true,
      pendingRemoval: false,
      hasOffering: true,
      offeringId: 'off-1',
    },
    {
      courseId: 'c-2',
      code: 'CSEN 402',
      name: 'Mandatory Two',
      creditHours: 6,
      courseType: 'Core',
      mandatoryReasons: ['unattended'],
      selected: false,
      pendingRemoval: true,
      hasOffering: true,
      offeringId: 'off-2',
    },
  ],
  availableNonMandatoryCourses: [
    {
      courseId: 'c-elec',
      offeringId: 'off-elec',
      code: 'HUMA 301',
      name: 'Elective Course',
      creditHours: 4,
      courseType: 'Elective',
      selected: false,
      fitsInRemainingHours: true,
    },
  ],
};

const renderAt = (entry) =>
  render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route path="/draft-courses" element={<DraftCourseSelection />} />
        <Route path="/draft-courses/:studentId" element={<DraftCourseSelection />} />
      </Routes>
    </MemoryRouter>,
  );

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('DraftCourseSelection (Req 63)', () => {
  it('supports student lookup navigation when opened without a studentId parameter', async () => {
    getDraftCourseSelection.mockResolvedValue({ data: BASE_PAYLOAD });
    renderAt('/draft-courses');

    fireEvent.change(screen.getByLabelText('Advising Student ID'), { target: { value: '59-10003' } });
    fireEvent.click(screen.getByRole('button', { name: 'Load student draft' }));

    expect(await screen.findByText(/Layla Amr \(59-10003\)/)).toBeInTheDocument();
    expect(getDraftCourseSelection).toHaveBeenCalledWith('59-10003');
  });

  it('displays probation 25%-reduced allowance, omits absent Req 60 bachelor project cleanly, and saves mandatory selection', async () => {
    getDraftCourseSelection.mockResolvedValue({ data: BASE_PAYLOAD });
    const updated = {
      ...BASE_PAYLOAD,
      creditAllowance: {
        ...BASE_PAYLOAD.creditAllowance,
        mandatoryHours: 14,
        totalSelectedHours: 14,
        remainingHours: 4,
        canAddNonMandatory: true,
        blockReason: null,
      },
      mandatoryCandidates: BASE_PAYLOAD.mandatoryCandidates.map((c) => ({ ...c, selected: true })),
    };
    selectMandatoryCourses.mockResolvedValue({ data: updated });

    renderAt('/draft-courses/59-10003');

    expect(await screen.findByText(/Probation: 25% reduced \(rounded up\)/)).toBeInTheDocument();
    expect(screen.getAllByText('18 hrs', { selector: '.dcs-metric-value' })).toHaveLength(2);
    expect(screen.queryByText('Bachelor Project')).not.toBeInTheDocument();
    expect(screen.getByText('Mandatory courses must be selected before adding other non-mandatory courses.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add course' })).toBeDisabled();

    // Check second mandatory candidate and save
    const checkboxes = screen.getAllByRole('checkbox');
    fireEvent.click(checkboxes[1]);
    fireEvent.click(screen.getByRole('button', { name: 'Save mandatory courses' }));

    await waitFor(() => {
      expect(selectMandatoryCourses).toHaveBeenCalledWith('59-10003', ['c-1', 'c-2'], 't-1');
    });
    expect(await screen.findByRole('status')).toHaveTextContent('Mandatory course selection saved to the draft schedule.');
    expect(screen.getByRole('button', { name: 'Add course' })).toBeEnabled();
  });

  it('adds and removes non-mandatory courses and renders Req 60 bachelor project hours when present', async () => {
    const withBpAndUnlocked = {
      ...BASE_PAYLOAD,
      bachelorProject: { id: 'c-bp', code: 'BACH 800', name: 'Bachelor Project', creditHours: 4 },
      creditAllowance: {
        ...BASE_PAYLOAD.creditAllowance,
        bachelorProjectHours: 4,
        totalSelectedHours: 12,
        remainingHours: 6,
        canAddNonMandatory: true,
        blockReason: null,
      },
    };
    getDraftCourseSelection.mockResolvedValue({ data: withBpAndUnlocked });
    addNonMandatoryCourse.mockResolvedValue({
      data: {
        ...withBpAndUnlocked,
        availableNonMandatoryCourses: [
          { ...withBpAndUnlocked.availableNonMandatoryCourses[0], selected: true },
        ],
      },
    });
    removeDraftCourse.mockResolvedValue({ data: withBpAndUnlocked });

    renderAt('/draft-courses/59-10003');

    expect(await screen.findByText('Bachelor Project')).toBeInTheDocument();
    expect(screen.getByText(/4 hrs \(BACH 800\)/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Add course' }));
    await waitFor(() => {
      expect(addNonMandatoryCourse).toHaveBeenCalledWith('59-10003', {
        courseId: 'c-elec',
        offeringId: 'off-elec',
        termId: 't-1',
      });
    });

    const removeButtons = await screen.findAllByRole('button', { name: 'Remove' });
    fireEvent.click(removeButtons[0]);
    await waitFor(() => {
      expect(removeDraftCourse).toHaveBeenCalledWith('59-10003', expect.any(String), withBpAndUnlocked.term.id);
    });
  });

  it('shows clear API error feedback and keeps student search available', async () => {
    getDraftCourseSelection.mockRejectedValue({
      response: { data: { message: 'Advising student not found.' } },
    });

    renderAt('/draft-courses/59-99999');

    expect(await screen.findByRole('alert')).toHaveTextContent('Advising student not found.');
    expect(screen.getByLabelText('Advising Student ID')).toHaveValue('59-99999');
    expect(screen.queryByRole('link', { name: /back to mandatory courses/i })).not.toBeInTheDocument();
  });

  it('displays the public student ID when the route contains an internal record ID', async () => {
    const recordId = '6acb504a5100b45f8351a6bf';
    getDraftCourseSelection.mockResolvedValue({ data: BASE_PAYLOAD });
    renderAt(`/draft-courses/${recordId}`);

    expect(screen.getByLabelText('Advising Student ID')).toHaveValue('');
    expect(await screen.findByText(/Layla Amr \(59-10003\)/)).toBeInTheDocument();
    expect(screen.getByLabelText('Advising Student ID')).toHaveValue('59-10003');
    expect(getDraftCourseSelection).toHaveBeenCalledWith(recordId);
  });
});
