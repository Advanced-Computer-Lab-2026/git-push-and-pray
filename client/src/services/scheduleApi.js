import http, { downloadFile } from './http.js';

// Reqs 33 and 49
export const fetchMySchedule = () => http.get('/schedules/me').then((res) => res.data);

export const fetchCourseDetails = (courseCode) =>
  http.get(`/schedules/me/courses/${encodeURIComponent(courseCode)}`).then((res) => res.data);

export const downloadMySchedule = () => downloadFile('/schedules/me/download', 'my-schedule.pdf');

// Req 34
export const fetchEligibleSwapGroups = () =>
  http.get('/swaps/eligible-groups').then((res) => res.data);
