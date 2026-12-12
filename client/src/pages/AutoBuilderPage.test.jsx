import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import AutoBuilderPage from './AutoBuilderPage';
import * as autoBuilderService from '../services/autoBuilderService';

const sampleProposal = {
  proposalId: 'prop-1',
  complete: true,
  signature: 'off1:s1',
  student: { id: 'sp1', userId: 'u1', fullName: 'Omar Khaled', studentId: '55-10003' },
  term: { id: 't1', label: 'Spring 2026/2027', season: 'Spring', academicYear: '2026/2027' },
  matchScore: 94,
  totalCreditHours: 12,
  maxAllowedHours: 30,
  preferenceResults: [
    { priority: 1, label: 'Day off: Saturday', status: 'satisfied', detail: 'Saturday is completely free.' },
  ],
  metrics: { daysOnCampus: 2, daysOff: ['Saturday', 'Tuesday', 'Wednesday', 'Thursday'] },
  assignments: [
    {
      courseId: 'c1',
      offeringId: 'off1',
      code: 'CSEN 301',
      name: 'Data Structures',
      slots: [{ slotId: 's1', day: 'Sunday', startTime: '10:15', endTime: '11:45', componentType: 'lecture', groupNumber: 'L2' }],
    },
  ],
  availableOptions: {
    'off1:lecture': [
      { slotId: 's1', day: 'Sunday', startTime: '10:15', endTime: '11:45', groupNumber: 'L2', remaining: 10 },
      { slotId: 's2', day: 'Saturday', startTime: '08:30', endTime: '10:00', groupNumber: 'L1', remaining: 8 },
    ],
  },
  calendarPreview: {
    term: { season: 'Spring', academicYear: '2026/2027' },
    status: 'Draft Proposal',
    totalCreditHours: 12,
    daysOff: ['Saturday', 'Tuesday', 'Wednesday', 'Thursday'],
    week: [
      { day: 'Saturday', sessions: [] },
      { day: 'Sunday', sessions: [{ offeringId: 'off1', slotId: 's1', courseCode: 'CSEN 301', courseName: 'Data Structures', type: 'lecture', groupNumber: 'L2', startTime: '10:15', endTime: '11:45', room: 'H2' }] },
      { day: 'Monday', sessions: [] },
      { day: 'Tuesday', sessions: [] },
      { day: 'Wednesday', sessions: [] },
      { day: 'Thursday', sessions: [] },
    ],
  },
  warnings: [],
};

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it('renders full-page Auto-Builder with preference gauge, drag/drop move, regenerate, and accept', async () => {
  const proposeSpy = vi.spyOn(autoBuilderService, 'proposeAutoSchedule').mockResolvedValue(sampleProposal);
  const moveSpy = vi.spyOn(autoBuilderService, 'moveAutoScheduleSlot').mockResolvedValue({
    ...sampleProposal,
    matchScore: 70,
    preferenceResults: [
      { priority: 1, label: 'Day off: Saturday', status: 'not_satisfied', detail: '1 class(es) placed on Saturday.' },
    ],
  });
  const acceptSpy = vi.spyOn(autoBuilderService, 'acceptAutoSchedule').mockResolvedValue({
    proposalId: 'prop-1',
    validation: { valid: true, blockingCount: 0 },
  });

  render(
    <MemoryRouter initialEntries={['/auto-builder/u1?termId=t1']}>
      <Routes>
        <Route path="/auto-builder/:studentId" element={<AutoBuilderPage />} />
      </Routes>
    </MemoryRouter>,
  );

  await waitFor(() => {
    expect(screen.getByText('94%')).toBeInTheDocument();
  });
  expect(screen.getByText(/Omar Khaled/)).toBeInTheDocument();
  expect(screen.getByRole('link', { name: /Back to draft courses/i })).toHaveAttribute('href', '/draft-courses/u1?termId=t1');

  // Click Move -> shows valid Saturday L1 drop target -> updates score to 70%
  fireEvent.click(screen.getByRole('button', { name: 'Move' }));
  fireEvent.click(screen.getByRole('button', { name: /Drop here → L1/i }));
  await waitFor(() => {
    expect(moveSpy).toHaveBeenCalledWith('u1', {
      proposalId: 'prop-1',
      offeringId: 'off1',
      componentType: 'lecture',
      targetSlotId: 's2',
    });
  });
  expect(screen.getByText('70%')).toBeInTheDocument();

  // Drag & drop directly onto Saturday Slot 1 triggers move as well
  const lectureCard = screen.getByText('CSEN 301').closest('article');
  const saturdaySlotCell = screen.getAllByRole('cell')[0];
  const dataTransfer = {
    data: {},
    effectAllowed: 'none',
    dropEffect: 'none',
    setData(type, val) { this.data[type] = val; },
    getData(type) { return this.data[type] || ''; },
  };
  fireEvent.dragStart(lectureCard, { dataTransfer });
  fireEvent.dragEnter(saturdaySlotCell, { dataTransfer });
  fireEvent.dragOver(saturdaySlotCell, { dataTransfer });
  fireEvent.drop(saturdaySlotCell, { dataTransfer });
  expect(dataTransfer.dropEffect).toBe('move');
  await waitFor(() => {
    expect(moveSpy).toHaveBeenCalledTimes(2);
  });

  fireEvent.click(screen.getByRole('button', { name: 'Regenerate' }));
  await waitFor(() => {
    expect(proposeSpy).toHaveBeenCalledTimes(2);
  });

  fireEvent.click(screen.getByRole('button', { name: 'Accept & save draft' }));
  await waitFor(() => {
    expect(acceptSpy).toHaveBeenCalledWith('u1', 'prop-1');
  });
  expect(screen.getByText(/Auto-built schedule saved/i)).toBeInTheDocument();
});
