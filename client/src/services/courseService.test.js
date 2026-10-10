import { afterEach, describe, expect, it, vi } from 'vitest';
import apiClient from './apiClient';
import { courseService } from './courseService';

vi.mock('./apiClient', () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    delete: vi.fn(),
  },
}));

afterEach(() => {
  vi.clearAllMocks();
});

describe('courseService', () => {
  it('retrieves filtered courses from the catalogue API', async () => {
    const result = { success: true, data: [] };
    apiClient.get.mockResolvedValue({ data: result });

    await expect(courseService.getCourses({ courseType: 'core' })).resolves.toEqual(result);
    expect(apiClient.get).toHaveBeenCalledWith('/courses', { params: { courseType: 'core' } });
  });

  it('supports catalogue details and CRUD operations', async () => {
    const result = { success: true, data: { _id: 'course-1' } };
    apiClient.get.mockResolvedValue({ data: result });
    apiClient.post.mockResolvedValue({ data: result });
    apiClient.put.mockResolvedValue({ data: result });
    apiClient.delete.mockResolvedValue({ data: result });

    await expect(courseService.getCourseById('course-1')).resolves.toEqual(result);
    await expect(courseService.createCourse({ code: 'CSEN 101' })).resolves.toEqual(result);
    await expect(courseService.updateCourse('course-1', { code: 'CSEN 101' })).resolves.toEqual(result);
    await expect(courseService.deleteCourse('course-1')).resolves.toEqual(result);

    expect(apiClient.get).toHaveBeenCalledWith('/courses/course-1');
    expect(apiClient.post).toHaveBeenCalledWith('/courses', { code: 'CSEN 101' });
    expect(apiClient.put).toHaveBeenCalledWith('/courses/course-1', { code: 'CSEN 101' });
    expect(apiClient.delete).toHaveBeenCalledWith('/courses/course-1');
  });
});
