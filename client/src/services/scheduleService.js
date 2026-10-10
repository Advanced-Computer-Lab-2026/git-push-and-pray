import http from './http.js';


export const getMySchedule = () => http.get('/schedules/me').then((res) => res.data.data);

export const getCourseDetails = (courseCode) =>
  http.get(`/schedules/me/courses/${encodeURIComponent(courseCode)}`).then((res) => res.data.data);


