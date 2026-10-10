// client/src/services/academicRecordsService.js
// Calls the back end. The page never calls localhost:5000 directly.
const API = 'http://localhost:5000/api';

// For testing: sends the logged-in user's ID to the back end as ?as=
// Later, replace this with the real login token.
export async function getAcademicHistory(studentId, viewerId) {
  const response = await fetch(
    `${API}/students/${studentId}/academic-history?as=${viewerId}`
  );
  const json = await response.json();
  if (!json.success) throw new Error(json.message);
  return json.data;
}