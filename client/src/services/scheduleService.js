import http from './http.js';

// Every function = one backend endpoint. Pages call these; they never write URLs themselves.
// The server wraps answers as { success, message, data }, so we return res.data.data.

// Req 33
export const getMySchedule = () => http.get('/schedules/me').then((res) => res.data.data);

export const getCourseDetails = (courseCode) =>
  http.get(`/schedules/me/courses/${encodeURIComponent(courseCode)}`).then((res) => res.data.data);

// Req 34
export const getEligibleSwapGroups = () =>
  http.get('/swaps/eligible-groups').then((res) => res.data.data);
