import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import RoadmapPage from './RoadmapPage';
import * as roadmapService from '../services/roadmapService';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'u1', _id: 'u1', role: 'advising-student', fullName: 'Blocked Student' },
  }),
}));

const sampleRoadmap = {
  student: {
    id: 'u1',
    studentId: '55-91001',
    fullName: 'Blocked Student',
    major: 'CS',
    currentSemester: 6,
    gpa: 3.1,
    standing: 'Good Standing',
    completedHours: 12,
    totalHours: 26,
    remainingHours: 14,
    percentProgress: 46,
    completedCoursesCount: 2,
    inProgressCoursesCount: 0,
    failedCoursesCount: 1,
    remainingCoursesCount: 3,
    degreeCompleted: false,
  },
  term: { id: 't1', season: 'Spring', academicYear: '2026/2027' },
  nodes: [
    {
      courseId: 'c1', code: 'CSEN 102', name: 'Intro to CS', shortName: 'Intro to CS',
      hours: 6, type: 'core', semester: 1, season: 'Winter / Spring', status: 'completed', grade: 'B+',
      prerequisites: [], missingPrereqs: [], directUnlocks: ['CSEN 202'], unlocks: ['CSEN 202', 'CSEN 301', 'CSEN 602'],
      onCriticalPath: false, isElectiveSlot: false,
    },
    {
      courseId: 'c2', code: 'CSEN 202', name: 'Intro to Programming', shortName: 'Intro to Programming',
      hours: 6, type: 'core', semester: 2, season: 'Winter / Spring', status: 'completed', grade: 'B',
      prerequisites: ['CSEN 102'], missingPrereqs: [], directUnlocks: ['CSEN 301'], unlocks: ['CSEN 301', 'CSEN 602'],
      onCriticalPath: false, isElectiveSlot: false,
    },
    {
      courseId: 'c3', code: 'CSEN 301', name: 'Data Structures', shortName: 'Data Structures',
      hours: 6, type: 'core', semester: 3, season: 'Winter / Spring', status: 'failed', grade: null,
      prerequisites: ['CSEN 102', 'CSEN 202'], missingPrereqs: [], directUnlocks: ['CSEN 602'], unlocks: ['CSEN 602'],
      onCriticalPath: true, isElectiveSlot: false,
    },
    {
      courseId: 'c4', code: 'CSEN 602', name: 'Operating Systems', shortName: 'Operating Systems',
      hours: 4, type: 'core', semester: 6, season: 'Spring', status: 'locked', grade: null,
      prerequisites: ['CSEN 301'], missingPrereqs: ['CSEN 301'], directUnlocks: [], unlocks: [],
      onCriticalPath: true, isElectiveSlot: false,
    },
    {
      courseId: 'c5', code: 'CSEN 1061', name: 'Machine Learning', shortName: 'Machine Learning',
      hours: 4, type: 'elective', semester: null, season: 'Winter / Spring', status: 'available', grade: null,
      prerequisites: [], missingPrereqs: [], directUnlocks: [], unlocks: [],
      onCriticalPath: false, isElectiveSlot: true,
    },
  ],
  edges: [
    { from: 'CSEN 102', to: 'CSEN 202' },
    { from: 'CSEN 202', to: 'CSEN 301' },
    { from: 'CSEN 301', to: 'CSEN 602' },
  ],
  electiveSlots: [
    {
      id: 'ELECTIVE_SLOT',
      code: 'Elective slot',
      name: '1 Elective option',
      shortName: 'Elective slot',
      hours: 4,
      type: 'elective',
      semester: null,
      status: 'available',
      options: [
        { code: 'CSEN 1061', name: 'Machine Learning', hours: 4, status: 'available', grade: null, season: 'Winter / Spring', missingPrereqs: [] },
      ],
    },
  ],
  criticalPath: {
    chain: ['CSEN 301', 'CSEN 602'],
    length: 2,
    minTermsRequired: 4,
    termSchedule: [
      { code: 'CSEN 301', season: 'Winter', academicYear: '2027/2028' },
      { code: 'CSEN 602', season: 'Spring', academicYear: '2027/2028' },
    ],
  },
  earliestGraduationTerm: { offset: 3, season: 'Spring', academicYear: '2027/2028' },
  dataWarnings: [],
};

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it('renders summary, SVG nodes, locked blocker details, and filters cleanly', async () => {
  vi.spyOn(roadmapService, 'getMyRoadmap').mockResolvedValue(sampleRoadmap);

  render(
    <MemoryRouter initialEntries={['/roadmap']}>
      <Routes>
        <Route path="/roadmap" element={<RoadmapPage />} />
      </Routes>
    </MemoryRouter>,
  );

  await waitFor(() => {
    expect(screen.getByText(/12 \/ 26 cr \(46%\)/)).toBeInTheDocument();
  });
  expect(screen.getByText(/Spring 2027\/2028/)).toBeInTheDocument();

  // Hover Data Structures pill -> hover card shows the full course name; breadcrumb traces the chain
  const dsNode = screen.getByRole('button', { name: /CSEN 301 Data Structures/i });
  fireEvent.mouseEnter(dsNode);
  expect(screen.getByRole('tooltip')).toHaveTextContent(/Data Structures/i);
  expect(screen.getByText(/CSEN 301 \(Current Hover\)/)).toBeInTheDocument();
  expect(screen.getByText(/Unlocks CSEN 602/)).toBeInTheDocument();
  fireEvent.mouseLeave(dsNode);

  // Click locked course CSEN 602 and verify missing prerequisite callout
  const osNode = screen.getByRole('button', { name: /CSEN 602 Operating Systems/i });
  fireEvent.click(osNode);
  expect(screen.getByText(/Locked — complete CSEN 301 first\./i)).toBeInTheDocument();

  // Filter to Available now -> only Elective slot matches among nodes
  fireEvent.click(screen.getByRole('button', { name: 'Available now' }));
  expect(screen.queryByRole('button', { name: /CSEN 602 Operating Systems/i })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: /Elective slot/i })).toBeInTheDocument();
});
