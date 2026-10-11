// client/src/services/academicRecordsService.js
import { apiClient } from './apiClient';

// Req 54: academic history of a student (studentId = the student's user id).
export async function getAcademicHistory(studentId) {
  try {
    const { data } = await apiClient.get(`/students/${studentId}/academic-history`);
    if (!data.success) throw new Error(data.message);
    return data.data;
  } catch (error) {
    throw new Error(error.response?.data?.message || error.message || 'Could not load the academic history.');
  }
}
