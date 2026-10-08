import http, { downloadFile } from './http.js';

// studentId: a student ID like '64-12345', or 'me' for an Advising Student viewing their own data
const base = (studentId) => `/academic/students/${encodeURIComponent(studentId)}`;

// Req 54
export const fetchAcademicHistory = (studentId = 'me') =>
  http.get(`${base(studentId)}/history`).then((res) => res.data);

// Req 55
export const fetchTranscriptYears = (studentId = 'me') =>
  http.get(`${base(studentId)}/transcript/years`).then((res) => res.data);

export const fetchTranscript = (studentId = 'me', academicYear) =>
  http.get(`${base(studentId)}/transcript`, { params: { academicYear } }).then((res) => res.data);

// Req 56
export const downloadTranscript = (studentId = 'me', academicYear) =>
  downloadFile(`${base(studentId)}/transcript/pdf`, `transcript-${academicYear}.pdf`, {
    academicYear,
  });
