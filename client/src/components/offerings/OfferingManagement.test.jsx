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
    deleteOffering: vi.fn(),
    deleteSlot: vi.fn(),
    getOfferingById: vi.fn(),
    updateOffering: vi.fn(),
    updateSlot: vi.fn(),
  },
}));

const terms = [{ _id: 'term-1', season: 'Fall', academicYear: '2026' }];
const offering = {
  _id: 'offering-1',
  course: { _id: 'course-1', code: 'CS101', name: 'Introduction to Computing' },
  term: terms[0],
  instructors: [],
  eligibleGroups: [],
  slots: [],
  published: false,
};

beforeEach(() => {
  useAuth.mockReturnValue({ user: { role: 'administrator' } });
  offeringService.getOfferings.mockResolvedValue([]);
  offeringService.getFormOptions.mockResolvedValue({
    courses: [{ _id: 'course-1', code: 'CS101', name: 'Introduction to Computing' }],
    terms,
    instructors: [],
  });
  offeringService.createOffering.mockResolvedValue(offering);
  offeringService.deleteOffering.mockResolvedValue(offering);
  offeringService.deleteSlot.mockResolvedValue({ offeringId: 'offering-1', slotId: 'slot-1' });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('OfferingManagement create and delete actions', () => {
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
