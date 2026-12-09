import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import RiskRadarPage from './RiskRadarPage';
import * as riskService from '../services/riskService';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'adv1', _id: 'adv1', role: 'advisor', fullName: 'Advisor One' },
  }),
}));

const sampleEntry = {
  student: {
    id: 'u1',
    profileId: 'p1',
    studentId: '52-92001',
    fullName: 'Omar Critical',
    email: 'crit@student.guc.edu.eg',
    major: 'CS',
    currentSemester: 8,
    gpa: 3.9,
    standing: 'Probation',
    advisor: { id: 'adv1', fullName: 'Advisor One' },
  },
  score: 82,
  level: 'Critical',
  topReasons: ['2 consecutive probation semesters (termination warning).'],
  breakdown: [
    { key: 'consecutive_probation', label: 'Consecutive probation', points: 35, reason: '2 consecutive probation semesters (termination warning).' },
  ],
  signalKeys: ['consecutive_probation'],
  trend: 'up',
  scoreDelta: 10,
  lastUpdatedAt: '2026-12-09',
  review: null,
};

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it('renders summary, ranked list, detail drawer deep-links, and submits advisor review', async () => {
  vi.spyOn(riskService, 'getRiskList').mockResolvedValue({
    items: [sampleEntry],
    pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
  });
  vi.spyOn(riskService, 'getRiskSummary').mockResolvedValue({
    totalStudents: 1,
    byLevel: { Critical: 1, High: 0, Medium: 0, Low: 0 },
    topSignals: [{ key: 'consecutive_probation', label: 'Consecutive probation', count: 1 }],
    newlyCriticalThisWeekCount: 1,
  });
  const reviewSpy = vi.spyOn(riskService, 'submitRiskReview').mockResolvedValue({
    ...sampleEntry,
    review: { reviewerName: 'Advisor One', reviewedAt: '2026-12-09T10:00:00Z', note: 'Met student', snoozed: false },
  });

  render(
    <MemoryRouter initialEntries={['/risk-radar']}>
      <Routes>
        <Route path="/risk-radar" element={<RiskRadarPage />} />
      </Routes>
    </MemoryRouter>,
  );

  await waitFor(() => {
    expect(screen.getByText('Omar Critical')).toBeInTheDocument();
  });

  fireEvent.click(screen.getByText('Omar Critical'));
  expect(screen.getByRole('link', { name: 'View roadmap' })).toHaveAttribute('href', '/roadmap/u1');
  expect(screen.getByRole('link', { name: 'Auto-build schedule' })).toHaveAttribute('href', '/draft-courses/u1?autobuild=1');

  fireEvent.change(screen.getByPlaceholderText(/Add review note/i), { target: { value: 'Met student' } });
  fireEvent.click(screen.getByRole('button', { name: 'Mark reviewed' }));

  await waitFor(() => {
    expect(reviewSpy).toHaveBeenCalledWith('u1', { note: 'Met student', snoozeUntil: null });
  });
});
