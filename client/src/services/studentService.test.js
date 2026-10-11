import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from './apiClient';
import { getStudents, setStudentAccountStatus, getStudentById, getStudentProfile } from './studentService';

vi.mock('./apiClient', () => ({
  apiClient: {
    get: vi.fn(),
    patch: vi.fn(),
  },
}));

afterEach(() => {
  vi.clearAllMocks();
});

describe('studentService', () => {
  it('sends directory search and filter criteria together', async () => {
    apiClient.get.mockResolvedValue({ data: { data: [] } });

    await getStudents({
      search: '64-12345',
      filters: { studentType: 'Normal Student', accountStatus: 'active' },
    });

    expect(apiClient.get).toHaveBeenCalledWith('/students', {
      params: {
        search: '64-12345',
        studentType: 'Normal Student',
        accountStatus: 'active',
      },
    });
  });

  it('patches the student account status and returns the updated status', async () => {
    const updatedStudent = { id: 'student-1', accountStatus: 'inactive' };
    apiClient.patch.mockResolvedValue({ data: { success: true, data: updatedStudent } });

    await expect(setStudentAccountStatus('student-1', 'inactive')).resolves.toEqual(updatedStudent);
    expect(apiClient.patch).toHaveBeenCalledWith('/students/student-1/account-status', {
      accountStatus: 'inactive',
    });
  });

  it('fetches a single student profile by id', async () => {
    const studentData = { id: 'student-1', studentId: '55-12345' };
    apiClient.get.mockResolvedValue({ data: { success: true, data: studentData } });

    await expect(getStudentById('student-1')).resolves.toEqual({ success: true, data: studentData });
    expect(apiClient.get).toHaveBeenCalledWith('/students/student-1');
  });

  it('fetches the authenticated student profile', async () => {
    const studentData = { id: 'student-me', studentId: '55-12345' };
    apiClient.get.mockResolvedValue({ data: { success: true, data: studentData } });

    await expect(getStudentProfile()).resolves.toEqual({ success: true, data: studentData });
    expect(apiClient.get).toHaveBeenCalledWith('/students/profile');
  });
});
