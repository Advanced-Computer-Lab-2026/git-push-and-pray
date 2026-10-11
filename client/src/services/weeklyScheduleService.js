import { apiClient } from './apiClient';

export const getMyWeeklySchedule = () => apiClient.get('/weekly-schedules/me').then((res) => res.data.data);
export const getMyRegisteredCourses = () => apiClient.get('/weekly-schedules/me/courses').then((res) => res.data.data);
export const getStudentWeeklySchedule = (studentProfileId) => apiClient.get(`/weekly-schedules/students/${studentProfileId}`).then((res) => res.data.data);
export const searchStudentsForSchedule = (search) => apiClient.get('/weekly-schedules/students', { params: { search } }).then((res) => res.data.data);
