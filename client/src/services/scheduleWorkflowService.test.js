import { expect, it, vi } from 'vitest';
import { apiClient } from './apiClient';
import { markScheduleReady, processSchedule } from './scheduleWorkflowService';

it.each([
  ['ready', markScheduleReady],
  ['process', processSchedule],
])('sends an empty JSON object for the %s transition', async (action, transition) => {
  const originalAdapter = apiClient.defaults.adapter;
  const result = { success: true };
  const adapter = vi.fn(async (config) => ({ data: result, status: 200, config }));
  apiClient.defaults.adapter = adapter;

  try {
    await expect(transition('student-id', 'term-id')).resolves.toEqual(result);
    expect(adapter).toHaveBeenCalledWith(expect.objectContaining({
      url: `/schedule-workflow/students/student-id/${action}`,
      method: 'post',
      params: { termId: 'term-id' },
      data: '{}',
    }));
  } finally {
    apiClient.defaults.adapter = originalAdapter;
  }
});
