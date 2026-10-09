import { useEffect, useMemo, useState } from 'react';
import { getStudents } from '../../services/studentService';
import './studentDirectory.css';

const formatDate = (value) => {
  if (!value) return '—';

  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString();
};

export default function StudentDirectory() {
  const [students, setStudents] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;

    async function loadStudents() {
      try {
        const response = await getStudents();
        if (!Array.isArray(response.data)) {
          throw new Error('The student directory response is invalid.');
        }
        if (active) setStudents(response.data);
      } catch {
        if (active) setError('Unable to load students.');
      } finally {
        if (active) setLoading(false);
      }
    }

    loadStudents();
    return () => {
      active = false;
    };
  }, []);

  const filteredStudents = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return students;

    return students.filter((student) =>
      [student.studentId, student.fullName, student.email]
        .some((value) => String(value || '').toLowerCase().includes(query)),
    );
  }, [search, students]);

  return (
    <section className="page students-page">
      <header className="page-header-container">
        <div className="page-title-group">
          <h1>Student Directory</h1>
          <p className="page-subtitle">GUC students and their current scheduling workflow status.</p>
        </div>
      </header>

      <div className="filters-bar">
        <label className="student-search-label" htmlFor="student-directory-search">
          Search students
        </label>
        <input
          id="student-directory-search"
          aria-label="Search students by student ID, full name, or GUC email"
          className="search-input"
          type="search"
          placeholder="Search by student ID, full name, or GUC email"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      </div>

      {error && <p className="student-directory-message" role="alert">{error}</p>}
      {loading && <p className="student-directory-message" role="status">Loading students…</p>}

      {!loading && !error && (
        <div className="student-directory-table-wrap">
          <table className="student-directory-table">
            <caption className="student-directory-caption">
              {filteredStudents.length} {filteredStudents.length === 1 ? 'student' : 'students'}
            </caption>
            <thead>
              <tr>
                <th scope="col">Full name</th>
                <th scope="col">GUC email</th>
                <th scope="col">Student ID</th>
                <th scope="col">Student type</th>
                <th scope="col">Major</th>
                <th scope="col">Current semester</th>
                <th scope="col">Assigned advisor</th>
                <th scope="col">Workflow status</th>
                <th scope="col">Blocking step</th>
                <th scope="col">Last updated</th>
              </tr>
            </thead>
            <tbody>
              {filteredStudents.map((student) => (
                <tr key={student.id}>
                  <td>{student.fullName || '—'}</td>
                  <td>{student.email || '—'}</td>
                  <td>{student.studentId || '—'}</td>
                  <td>{student.studentType || '—'}</td>
                  <td>{student.major || '—'}</td>
                  <td>{student.currentSemester ?? '—'}</td>
                  <td>{student.advisor || '—'}</td>
                  <td>{student.workflowStatus || '—'}</td>
                  <td>{student.blockingStep || '—'}</td>
                  <td>
                    <time dateTime={student.lastUpdatedAt || undefined}>
                      {formatDate(student.lastUpdatedAt)}
                    </time>
                  </td>
                </tr>
              ))}
              {filteredStudents.length === 0 && (
                <tr>
                  <td className="student-directory-empty" colSpan="10">
                    {search.trim() ? 'No students match your search.' : 'No students found.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
