import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import AnalyticsPage from './AnalyticsPage';
import * as analyticsService from '../services/analyticsService';
import { termService } from '../services/termService';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it('renders summary cards, demand vs supply info tooltip, heatmap, fill rates, recommendations, and exports CSV', async () => {
  vi.spyOn(termService, 'getTerms').mockResolvedValue({
    data: [
      { _id: 't1', season: 'Spring', academicYear: '2026/2027', status: 'Active' },
      { _id: 't2', season: 'Summer', academicYear: '2028/2029', status: 'Upcoming' },
    ],
  });

  vi.spyOn(analyticsService, 'getAnalyticsSummary').mockResolvedValue({
    term: { id: 't1', season: 'Spring', academicYear: '2026/2027' },
    empty: false,
    totalPublishedSeats: 270,
    totalAssignedSeats: 214,
    overallSeatUtilizationPercent: 79.3,
    roomUtilizationPercent: 42.5,
    totalRoomsCount: 4,
    totalGroups: 5,
    fullGroupsCount: 1,
    almostFullGroupsCount: 2,
    underusedGroupsCount: 2,
    shortageCoursesCount: 1,
    totalSeatShortage: 48,
    hotspotsCount: 4,
  });

  vi.spyOn(analyticsService, 'getAnalyticsDemandSupply').mockResolvedValue({
    term: { id: 't1', season: 'Spring', academicYear: '2026/2027' },
    demandDefinition: 'Expected demand includes standard-path eligible plus mandatory failed/unattended.',
    activeAdvisingStudentsCount: 12,
    shortageCoursesCount: 1,
    totalSeatShortage: 48,
    courses: [
      {
        courseCode: 'CSEN 501',
        courseName: 'Data Structures & Algorithms',
        forcedDemand: 10,
        standardDemand: 40,
        totalDemand: 50,
        minPublishedSeats: 2,
        maxShortage: 48,
        hasShortage: true,
        components: [
          { componentType: 'lecture', demand: 50, publishedSeats: 2, assignedSeats: 2, groupCount: 1, gap: -48, shortage: 48, hasShortage: true },
        ],
      },
    ],
  });

  vi.spyOn(analyticsService, 'getAnalyticsUtilization').mockResolvedValue({
    term: { id: 't1', season: 'Spring', academicYear: '2026/2027' },
    buildings: ['B9', 'C7'],
    allRooms: ['B9.901', 'C7.201'],
    days: ['Saturday'],
    timeBlocks: [{ key: '08:30-10:00', label: 'Slot 1', startTime: '08:30', endTime: '10:00' }],
    totalRoomsCount: 2,
    overallUtilizationPercent: 50,
    cells: [{ day: 'Saturday', blockKey: '08:30-10:00', roomsInUseCount: 1, totalRoomsCount: 2, utilizationPercent: 50, roomsInUse: ['C7.201'], unusedRooms: ['B9.901'] }],
  });

  vi.spyOn(analyticsService, 'getAnalyticsFillRates').mockResolvedValue({
    thresholds: { almostFullPercent: 90, underusedPercent: 30 },
    buildings: ['C7'],
    allRooms: ['C7.201'],
    groups: [
      { offeringId: 'o1', courseCode: 'CSEN 401', courseName: 'Comp Arch', componentType: 'tutorial', groupNumber: 'T1', day: 'Sunday', startTime: '10:15', endTime: '11:45', room: 'C7.201', building: 'C7', assigned: 59, capacity: 60, remaining: 1, utilizationPercent: 98.3, status: 'almost_full', statusLabel: 'Almost full' },
    ],
  });

  vi.spyOn(analyticsService, 'getAnalyticsHotspots').mockResolvedValue({
    term: { id: 't1', season: 'Spring', academicYear: '2026/2027' },
    totalRequests: 4,
    mostRequestedFrom: [
      { courseCode: 'CSEN 401', componentType: 'tutorial', groupNumber: 'T1', day: 'Sunday', startTime: '10:15', endTime: '11:45', room: 'C7.201', requestCount: 4, pendingCount: 2, approvedCount: 2 },
    ],
    mostRequestedReplacements: [
      { courseCode: 'CSEN 401', componentType: 'tutorial', groupNumber: 'T2', day: 'Wednesday', startTime: '12:00', endTime: '13:30', room: 'B9.901', requestCount: 2, source: 'approved' },
    ],
  });

  vi.spyOn(analyticsService, 'getAnalyticsRecommendations').mockResolvedValue({
    recommendations: [
      { id: 'rec-1', category: 'shortage', severity: 'high', courseCode: 'CSEN 501', title: 'Expand CSEN 501', detail: '50 students need it, 2 seats published.' },
    ],
  });

  const exportSpy = vi.spyOn(analyticsService, 'downloadAnalyticsCsv').mockResolvedValue('analytics-demand-supply.csv');
  const activeFiltersSpy = vi.spyOn(analyticsService, 'setActiveAnalyticsFilters');

  render(
    <MemoryRouter initialEntries={['/analytics']}>
      <Routes>
        <Route path="/analytics" element={<AnalyticsPage />} />
      </Routes>
    </MemoryRouter>,
  );

  await waitFor(() => {
    expect(screen.getByText('270')).toBeInTheDocument();
  });
  expect(activeFiltersSpy).toHaveBeenLastCalledWith(expect.objectContaining({ termId: 't1' }));
  fireEvent.change(screen.getByLabelText('Building'), { target: { value: 'C7' } });
  await waitFor(() => {
    expect(activeFiltersSpy).toHaveBeenLastCalledWith(expect.objectContaining({ termId: 't1', building: 'C7' }));
  });
  expect(screen.getByText(/Shortage of 48/)).toBeInTheDocument();

  // Open info tooltip
  fireEvent.click(screen.getByRole('button', { name: /How demand is calculated/i }));
  expect(screen.getByText(/standard-path eligible plus mandatory/i)).toBeInTheDocument();

  // Switch across views
  fireEvent.click(screen.getByRole('button', { name: /Room Utilization Heatmap/i }));
  expect(screen.getByText('50%')).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: /Offering Fill Rates/i }));
  expect(screen.getByText('98.3%')).toBeInTheDocument();
  expect(screen.getAllByText(/Almost full/).length).toBeGreaterThanOrEqual(2);

  fireEvent.click(screen.getByRole('button', { name: /Recommendations/i }));
  expect(screen.getByText('Expand CSEN 501')).toBeInTheDocument();

  // CSV export
  fireEvent.click(screen.getByRole('button', { name: /Export current view \(CSV\)/i }));
  await waitFor(() => {
    expect(exportSpy).toHaveBeenCalled();
  });
  cleanup();
  expect(activeFiltersSpy).toHaveBeenLastCalledWith({});
});
