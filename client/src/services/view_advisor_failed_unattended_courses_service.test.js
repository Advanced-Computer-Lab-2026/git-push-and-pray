import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from './apiClient';
import { getMandatoryCourseCandidates } from './view_advisor_failed_unattended_courses_service';

vi.mock('./apiClient', () => ({
  apiClient: {
    get: vi.fn(),
  },
}));

afterEach(() => {
  vi.clearAllMocks();
});

describe('getMandatoryCourseCandidates', () => {
  it('requests candidate data from the advisor-courses API route', async () => {
    const result = { student: { studentId: '64-12345' }, mandatoryCourseCandidates: [] };
    apiClient.get.mockResolvedValue({ data: { success: true, data: result } });

    await expect(getMandatoryCourseCandidates('64/12345')).resolves.toEqual({
      success: true,
      data: result,
    });
    expect(apiClient.get).toHaveBeenCalledWith(
      '/advisor-courses/64%2F12345/mandatory-course-candidates',
    );
  });
});
