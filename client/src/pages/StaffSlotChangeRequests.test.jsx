import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { afterEach, expect, it, vi } from 'vitest';
import StaffSlotChangeRequests from './StaffSlotChangeRequests';
import {
  decideStaffSlotChangeRequest, listStaffSlotChangeRequests, reviewStaffSlotChangeRequest,
} from '../services/slotChangeService';

vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: { role: 'coordinator' } }) }));
vi.mock('../services/slotChangeService', () => ({
  decideStaffSlotChangeRequest: vi.fn(),
  listStaffSlotChangeRequests: vi.fn(),
  reviewStaffSlotChangeRequest: vi.fn(),
}));

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

const currentSlot = { day: 'Monday', startTime: '08:30', endTime: '10:00', room: 'H1', groupNumber: '1' };
const request = {
  id: 'first',
  courseCode: 'CSEN 101',
  courseName: 'Introduction to Computer Science',
  componentType: 'lecture',
  currentSlot,
  status: 'Pending',
  submittedAt: '2026-11-12T10:00:00Z',
  student: { studentId: '49-10005', fullName: 'Youssef Ali', advisor: 'advisor-1', advisorName: 'Mona Adel' },
};

it('combines search with course, advisor, status and inclusive submission date filters', async () => {
  listStaffSlotChangeRequests.mockResolvedValue({
    success: true,
    data: [request, {
      ...request,
      id: 'second',
      status: 'Approved',
      courseCode: 'MATH 101',
      submittedAt: '2026-11-13T10:00:00Z',
      student: { studentId: '49-10002', fullName: 'Ahmed Hassan', advisor: 'advisor-2', advisorName: 'Karim Fathy' },
    }],
  });
  render(<StaffSlotChangeRequests />);

  await screen.findByText('Ahmed Hassan');
  const search = screen.getByRole('searchbox');
  fireEvent.change(search, { target: { value: '49-10005' } });
  expect(screen.queryByText('Ahmed Hassan')).not.toBeInTheDocument();
  fireEvent.change(search, { target: { value: 'youssef' } });
  expect(screen.getByText('Youssef Ali')).toBeInTheDocument();
  fireEvent.change(search, { target: { value: 'csen 101' } });
  fireEvent.change(screen.getByLabelText('Advisor'), { target: { value: 'advisor-1' } });
  fireEvent.change(screen.getByLabelText('Course'), { target: { value: 'CSEN 101' } });
  fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'Pending' } });
  fireEvent.change(screen.getByLabelText('Submitted from'), { target: { value: '2026-11-12' } });
  fireEvent.change(screen.getByLabelText('Submitted to'), { target: { value: '2026-11-12' } });
  expect(screen.getByText('Youssef Ali')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'Approved' } });
  expect(screen.getByText('No requests match these filters.')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
  expect(screen.getByText('Ahmed Hassan')).toBeInTheDocument();
  expect(search).toHaveFocus();
});

it('compares alternatives, keeps conflicting slots unavailable and records the selected replacement', async () => {
  const available = { ...currentSlot, id: 'available', groupNumber: '2', day: 'Tuesday', remaining: 2, clashes: [] };
  const alternatives = [
    available,
    { ...currentSlot, id: 'full', groupNumber: '3', remaining: 0, clashes: [] },
    { ...currentSlot, id: 'clash', groupNumber: '4', remaining: 1, clashes: [{ ...currentSlot, code: 'MATH 101' }] },
  ];
  listStaffSlotChangeRequests.mockResolvedValue({ success: true, data: [request] });
  reviewStaffSlotChangeRequest.mockResolvedValue({ data: { ...request, alternatives } });
  decideStaffSlotChangeRequest.mockResolvedValue({ data: {
    id: request.id, status: 'Approved', response: { approvedSlot: available, note: 'Moved to group 2.' },
  } });
  render(<StaffSlotChangeRequests />);

  fireEvent.click(await screen.findByRole('button', { name: /review request for youssef ali/i }));
  const dialog = await screen.findByRole('dialog');
  const group2 = await within(dialog).findByRole('radio', { name: /Group 2/ });
  const approve = within(dialog).getByRole('button', { name: 'Approve replacement' });
  expect(approve).toBeDisabled();
  expect(within(dialog).getByRole('radio', { name: /Group 3/ })).toBeDisabled();
  expect(within(dialog).getByRole('radio', { name: /Group 4/ })).toBeDisabled();
  expect(within(dialog).getByText(/Clashes with MATH 101/)).toBeInTheDocument();
  fireEvent.click(group2);
  fireEvent.change(within(dialog).getByLabelText('Response note (optional)'), { target: { value: 'Moved to group 2.' } });
  fireEvent.click(approve);

  await waitFor(() => expect(decideStaffSlotChangeRequest).toHaveBeenCalledWith('first', {
    decision: 'Approved',
    replacementId: 'available',
    note: 'Moved to group 2.',
  }));
  expect(await screen.findByText('Slot-change request approved.')).toBeInTheDocument();
  expect(screen.getByText('Moved to group 2.')).toBeInTheDocument();
});
