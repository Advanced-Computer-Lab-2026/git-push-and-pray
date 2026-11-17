import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from './apiClient';
import { listScheduleActivityHistory } from './scheduleActivityHistoryService';

vi.mock('./apiClient', () => ({
  apiClient: { get: vi.fn() },
}));

afterEach(() => {
  vi.clearAllMocks();
});

describe('scheduleActivityHistoryService', () => {
  it('sends only active filters to the schedule activity history endpoint', async () => {
    apiClient.get.mockResolvedValue({ data: { data: { activities: [], total: 0 } } });

    await listScheduleActivityHistory({
      actionType: 'processed',
      startDate: '2026-03-01',
      endDate: '',
      search: '  58-10101  ',
    });

    expect(apiClient.get).toHaveBeenCalledWith('/schedule-activity-history', {
      params: {
        actionType: 'processed',
        startDate: '2026-03-01',
        search: '58-10101',
      },
    });
  });
});
