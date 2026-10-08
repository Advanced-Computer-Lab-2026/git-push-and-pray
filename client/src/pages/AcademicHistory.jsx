// Req 54 - academic history: completed courses with grades, current courses, remaining courses
import { Link, useParams } from 'react-router-dom';
import { fetchAcademicHistory } from '../api/academicApi.js';
import BackButton from '../components/BackButton.jsx';
import useFetch from '../hooks/useFetch.js';
import '../styles/scheduling.css';

// Route /academic-history           -> an Advising Student's own history
// Route /students/:studentId/...    -> Advisor / Coordinator viewing a student
export default function AcademicHistory() {
  const { studentId = 'me' } = useParams();
  const { data, error, loading } = useFetch(() => fetchAcademicHistory(studentId), [studentId]);

  return (
    <main className="page">
      <BackButton />
      <h2>Academic History</h2>

      {loading && <p role="status">Loading academic history…</p>}
      {error && (
        <p role="alert" className="alert">
          {error}
        </p>
      )}

      {data && (
        <>
          <div className="card summary">
            <div>
              <span className="muted">Student</span>
              <strong>
                {data.student.fullName} ({data.student.studentId})
              </strong>
            </div>
            <div>
              <span className="muted">Advisor</span>
              <strong>{data.student.advisor?.fullName ?? 'Not assigned'}</strong>
            </div>
            <div>
              <span className="muted">Major</span>
              <strong>{data.student.major}</strong>
            </div>
            <div>
              <span className="muted">GPA</span>
              <strong>{data.student.gpa}</strong>
            </div>
            <div>
              <span className="muted">Completed hours</span>
              <strong>{data.student.completedHours}</strong>
            </div>
            <div>
              <span className="muted">Current semester</span>
              <strong>{data.student.currentSemester}</strong>
            </div>
          </div>

          <p className="no-print">
            <Link to={studentId === 'me' ? '/transcript' : `/students/${studentId}/transcript`}>
              View transcript by academic year →
            </Link>
          </p>

          <section>
            <h3>Completed courses ({data.completedCourses.length})</h3>
            {data.completedCourses.length === 0 ? (
              <p className="muted">No completed courses yet.</p>
            ) : (
              <div className="table-scroll">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Code</th>
                      <th>Course</th>
                      <th>Credit hours</th>
                      <th>Grade</th>
                      <th>Term</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.completedCourses.map((c) => (
                      <tr key={c.courseCode}>
                        <td>{c.courseCode}</td>
                        <td>{c.courseName}</td>
                        <td>{c.creditHours}</td>
                        <td>{c.grade}</td>
                        <td>
                          {c.season} {c.academicYear}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section>
            <h3>Current courses ({data.currentCourses.length})</h3>
            {data.currentCourses.length === 0 ? (
              <p className="muted">No courses in progress.</p>
            ) : (
              <div className="table-scroll">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Code</th>
                      <th>Course</th>
                      <th>Credit hours</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.currentCourses.map((c) => (
                      <tr key={c.courseCode}>
                        <td>{c.courseCode}</td>
                        <td>{c.courseName}</td>
                        <td>{c.creditHours}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section>
            <h3>Remaining courses ({data.remainingCourses.length})</h3>
            {data.remainingCourses.length === 0 ? (
              <p className="muted">No remaining courses.</p>
            ) : (
              <div className="table-scroll">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Code</th>
                      <th>Course</th>
                      <th>Credit hours</th>
                      <th>Prerequisites</th>
                      <th>Offered in</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.remainingCourses.map((c) => (
                      <tr key={c.courseCode}>
                        <td>{c.courseCode}</td>
                        <td>
                          {c.courseName}
                          {c.previouslyFailed && <span className="badge">Failed before</span>}
                        </td>
                        <td>{c.creditHours}</td>
                        <td>{c.prerequisites.length ? c.prerequisites.join(', ') : 'None'}</td>
                        <td>{c.offeringSeason ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </main>
  );
}
