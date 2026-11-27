import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { useAuth } from '../../context/AuthContext';
import { offeringService } from '../../services/offeringService';
import OfferingManagement from './OfferingManagement';

vi.mock('../../context/AuthContext', () => ({
  useAuth: vi.fn(),
}));

vi.mock('../../services/offeringService', () => ({
  offeringService: {
    getOfferings: vi.fn(),
    getFormOptions: vi.fn(),
    createOffering: vi.fn(),
    duplicateOfferings: vi.fn(),
    deleteOffering: vi.fn(),
    deleteSlot: vi.fn(),
    getOfferingById: vi.fn(),
    updateOffering: vi.fn(),
    updateSlot: vi.fn(),
  },
}));

const terms = [{ _id: 'term-1', season: 'Fall', academicYear: '2026' }];
const duplicationTerms = [
  {
    _id: 'target-term',
    season: 'Fall',
    academicYear: '2026/2027',
    dates: { termStart: '2026-09-01' },
  },
  {
    _id: 'source-term',
    season: 'Spring',
    academicYear: '2025/2026',
    dates: { termStart: '2026-02-01' },
  },
  {
    _id: 'old-fall',
    season: 'Fall',
    academicYear: '2024/2025',
    dates: { termStart: '2024-09-01' },
  },
  {
    _id: 'future-summer',
    season: 'Summer',
    academicYear: '2027/2028',
    dates: { termStart: '2027-06-01' },
  },
];
const offering = {
  _id: 'offering-1',
  course: { _id: 'course-1', code: 'CS101', name: 'Introduction to Computing' },
  term: terms[0],
  instructors: [],
  eligibleGroups: [],
  slots: [],
  published: false,
};

const sourceOfferingsForDuplication = [
  {
    _id: 'source-offering-1',
    course: { _id: 'course-1', code: 'CS101', name: 'Introduction to Computing' },
  },
  {
    _id: 'source-offering-2',
    course: { _id: 'course-2', code: 'CS102', name: 'Data Structures' },
  },
];
const targetOfferingsForDuplication = [{
  _id: 'existing-offering-2',
  course: { _id: 'course-2', code: 'CS102', name: 'Data Structures' },
}];

function mockDuplicationPreview() {
  offeringService.getOfferings.mockImplementation(({ term }) => Promise.resolve(
    term === 'source-term' ? sourceOfferingsForDuplication : targetOfferingsForDuplication,
  ));
}

beforeEach(() => {
  useAuth.mockReturnValue({ user: { role: 'administrator' } });
  offeringService.getOfferings.mockResolvedValue([]);
  offeringService.getFormOptions.mockResolvedValue({
    courses: [{ _id: 'course-1', code: 'CS101', name: 'Introduction to Computing' }],
    terms,
    instructors: [],
  });
  offeringService.createOffering.mockResolvedValue(offering);
  offeringService.duplicateOfferings.mockResolvedValue({
    summary: { created: 1, skipped: 0, conflicted: 0 },
    createdOfferings: [{ offeringId: 'copied-1', courseCode: 'CS101' }],
    skippedOfferings: [],
    conflicts: [],
  });
  offeringService.deleteOffering.mockResolvedValue(offering);
  offeringService.deleteSlot.mockResolvedValue({ offeringId: 'offering-1', slotId: 'slot-1' });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('OfferingManagement create and delete actions', () => {
  it('uses distinct theme status colors and a compact offering edit dialog', async () => {
    offeringService.getOfferings.mockResolvedValue([
      offering,
      { ...offering, _id: 'offering-2', published: true },
    ]);

    render(<OfferingManagement terms={terms} termsLoading={false} />);

    const draftBadge = await screen.findByText('Draft');
    const publishedBadge = screen.getByText('Published');
    expect(draftBadge).toHaveClass('badge-draft');
    expect(publishedBadge).toHaveClass('badge-published');

    fireEvent.click(screen.getAllByRole('button', { name: 'Edit' })[0]);
    const editDialog = await screen.findByRole('dialog', { name: 'Update course offering' });
    expect(editDialog.querySelector('.modal-content')).toHaveClass('offering-edit-modal');
  });

  it('creates an offering from the Course Offerings tab', async () => {
    render(<OfferingManagement terms={terms} termsLoading={false} />);

    fireEvent.click(await screen.findByRole('button', { name: /create offering/i }));

    const dialog = await screen.findByRole('dialog', { name: 'Create course offering' });
    fireEvent.change(within(dialog).getByLabelText('Room'), { target: { value: 'Hall C1' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create offering' }));

    await waitFor(() => {
      expect(offeringService.createOffering).toHaveBeenCalledWith(
        expect.objectContaining({ course: 'course-1', term: 'term-1' }),
      );
    });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('duplicates offerings into the selected target and displays conflict details', async () => {
    mockDuplicationPreview();
    offeringService.duplicateOfferings.mockResolvedValue({
      summary: { created: 1, skipped: 1, conflicted: 1 },
      createdOfferings: [{ offeringId: 'copied-1', courseCode: 'CS101' }],
      skippedOfferings: [{
        sourceOfferingId: 'source-offering-2',
        courseCode: 'CS102',
      }],
      conflicts: [{
        copiedOfferingId: 'copied-1',
        copiedCourseCode: 'CS101',
        copiedSlotId: 'copied-slot-1',
        conflictingOfferingId: 'existing-1',
        conflictingCourseCode: 'CS103',
        conflictingSlotId: 'existing-slot-1',
        type: 'instructor',
        message: 'An assigned instructor already has an overlapping slot in this academic term.',
      }],
    });

    render(<OfferingManagement terms={duplicationTerms} termsLoading={false} />);

    fireEvent.click(await screen.findByRole('button', { name: 'Duplicate offerings' }));
    const dialog = await screen.findByRole('dialog', { name: 'Duplicate course offerings' });
    const sourceTerm = within(dialog).getByLabelText('Source academic term');

    expect(within(sourceTerm).getByRole('option', { name: 'Spring 2025/2026' }))
      .toBeInTheDocument();
    expect(within(sourceTerm).queryByRole('option', { name: 'Fall 2024/2025' }))
      .not.toBeInTheDocument();
    expect(within(sourceTerm).queryByRole('option', { name: 'Summer 2027/2028' }))
      .not.toBeInTheDocument();

    fireEvent.change(sourceTerm, { target: { value: 'source-term' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Review duplication' }));

    expect(await within(dialog).findByRole('heading', { name: 'Review duplication' }))
      .toBeInTheDocument();
    expect(within(dialog).getByText(/Will be copied/)).toBeInTheDocument();
    expect(within(dialog).getByText(/Will be skipped/)).toBeInTheDocument();
    expect(within(dialog).getByText(/CS102/)).toBeInTheDocument();
    expect(offeringService.duplicateOfferings).not.toHaveBeenCalled();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Confirm duplication' }));

    await waitFor(() => {
      expect(offeringService.duplicateOfferings).toHaveBeenCalledWith({
        sourceTermId: 'source-term',
        targetTermId: 'target-term',
      });
    });
    expect(await within(dialog).findByText(/Created 1 draft offering/)).toBeInTheDocument();
    expect(within(dialog).getByText(/Skipped existing offerings/)).toBeInTheDocument();
    expect(within(dialog).getByText(/Instructor conflict/)).toBeInTheDocument();
    await waitFor(() => {
      expect(offeringService.getOfferings).toHaveBeenCalledWith({ term: 'target-term' });
    });
  });

  it('does not duplicate offerings when cancelled from the review step', async () => {
    mockDuplicationPreview();

    render(<OfferingManagement terms={duplicationTerms} termsLoading={false} />);

    fireEvent.click(await screen.findByRole('button', { name: 'Duplicate offerings' }));
    const dialog = await screen.findByRole('dialog', { name: 'Duplicate course offerings' });
    fireEvent.change(within(dialog).getByLabelText('Source academic term'), {
      target: { value: 'source-term' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Review duplication' }));
    await within(dialog).findByRole('heading', { name: 'Review duplication' });

    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));

    expect(screen.queryByRole('dialog', { name: 'Duplicate course offerings' }))
      .not.toBeInTheDocument();
    expect(offeringService.duplicateOfferings).not.toHaveBeenCalled();
  });

  it('deletes an offering after confirmation', async () => {
    offeringService.getOfferings
      .mockResolvedValueOnce([offering])
      .mockResolvedValueOnce([]);

    render(<OfferingManagement terms={terms} termsLoading={false} />);

    fireEvent.click(await screen.findByRole('button', { name: 'Delete CS101 offering' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete permanently' }));

    await waitFor(() => {
      expect(offeringService.deleteOffering).toHaveBeenCalledWith('offering-1');
    });
    expect(await screen.findByText(/No offerings for Fall 2026/)).toBeInTheDocument();
  });

  it('shows the server reason when an offering cannot be deleted', async () => {
    offeringService.getOfferings.mockResolvedValueOnce([offering]);
    offeringService.deleteOffering.mockRejectedValueOnce({
      response: { data: { message: 'Offering is used by a student schedule.' } },
    });

    render(<OfferingManagement terms={terms} termsLoading={false} />);

    fireEvent.click(await screen.findByRole('button', { name: 'Delete CS101 offering' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete permanently' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Offering is used by a student schedule.',
    );
    expect(screen.getByRole('dialog', { name: 'Delete course offering' })).toBeInTheDocument();
  });

  it('deletes a teaching group without deleting its course offering', async () => {
    const offeringWithSlot = {
      ...offering,
      slots: [{
        _id: 'slot-1',
        componentType: 'lecture',
        groupNumber: 'L1',
        day: 'Monday',
        startTime: '09:00',
        endTime: '10:00',
        location: 'Hall C1',
        capacity: 30,
        assignedStudentsCount: 0,
      }],
    };
    offeringService.getOfferings.mockResolvedValue([offeringWithSlot]);
    offeringService.getOfferingById
      .mockResolvedValueOnce(offeringWithSlot)
      .mockResolvedValueOnce({ ...offeringWithSlot, slots: [] });

    render(<OfferingManagement terms={terms} termsLoading={false} />);

    fireEvent.click(await screen.findByRole('button', { name: 'View' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Delete lecture group L1' }));
    const confirmDialog = screen.getByRole('dialog', { name: 'Delete lecture group' });
    fireEvent.click(within(confirmDialog).getByRole('button', { name: 'Delete group' }));

    await waitFor(() => {
      expect(offeringService.deleteSlot).toHaveBeenCalledWith('offering-1', 'slot-1');
    });
    expect(offeringService.deleteOffering).not.toHaveBeenCalled();
    expect(await screen.findByText('No groups have been added to this offering.')).toBeInTheDocument();
  });

  it('shows the server reason when a teaching group cannot be deleted', async () => {
    const offeringWithSlot = {
      ...offering,
      slots: [{
        _id: 'slot-1',
        componentType: 'lab',
        groupNumber: 'Lab1',
        day: 'Monday',
        startTime: '09:00',
        endTime: '10:00',
        location: 'Lab 1',
        capacity: 30,
        assignedStudentsCount: 1,
      }],
    };
    offeringService.getOfferings.mockResolvedValue([offeringWithSlot]);
    offeringService.getOfferingById.mockResolvedValue(offeringWithSlot);
    offeringService.deleteSlot.mockRejectedValueOnce({
      response: { data: { message: 'Group has assigned students.' } },
    });

    render(<OfferingManagement terms={terms} termsLoading={false} />);

    fireEvent.click(await screen.findByRole('button', { name: 'View' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Delete lab group Lab1' }));
    const confirmDialog = screen.getByRole('dialog', { name: 'Delete lab group' });
    fireEvent.click(within(confirmDialog).getByRole('button', { name: 'Delete group' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Group has assigned students.');
    expect(screen.getByRole('dialog', { name: 'Delete lab group' })).toBeInTheDocument();
  });

  it('shows a permission notice to non-administrators', () => {
    useAuth.mockReturnValue({ user: { role: 'advisor' } });

    render(<OfferingManagement terms={terms} termsLoading={false} />);

    expect(screen.getByRole('status')).toHaveTextContent(
      'Only administrators can manage course offerings.',
    );
    expect(offeringService.getOfferings).not.toHaveBeenCalled();
    expect(offeringService.getFormOptions).not.toHaveBeenCalled();
  });
});
