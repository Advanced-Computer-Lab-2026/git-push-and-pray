import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getMyRegisteredCourses } from '../services/weeklyScheduleService';
import './catalogue/ScheduleTemplates.css';
import PageHero from '../components/common/PageHero';

const termLabel = (term) => [term?.season, term?.academicYear].filter(Boolean).join(' ');

export default function RegisteredCoursesPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    getMyRegisteredCourses()
      .then(setData)
      .catch((requestError) => setError(requestError.response?.data?.message || 'Could not load your registered courses.'))
      .finally(() => setLoading(false));
  }, []);

  const registration = data?.registration;

  return (
    <section className="page template-page">
      <PageHero
        title="My registered courses"
        subtitle="Your registration for this term, course by course, with credit hours."
      />

      {loading && <p className="hint">Loading your courses…</p>}
      {error && <p className="alert error">{error}</p>}
      {!loading && !error && !registration && <p className="hint">You have no registered courses yet.</p>}

      {registration && (
        <>
          <p className="hint">
            {termLabel(registration.term)}
            {registration.groupNumber ? ` · Group ${registration.groupNumber}` : ''}
            {` · ${registration.courseCount} courses · ${registration.totalCreditHours} credit hours`}
          </p>

          <table>
            <thead>
              <tr><th>Course code</th><th>Course name</th><th>Credit hours</th></tr>
            </thead>
            <tbody>
              {registration.courses.map((course) => (
                <tr key={course.courseCode}>
                  <td>{course.courseCode}</td>
                  <td>{course.courseName}</td>
                  <td>{course.creditHours}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="total-row">
                <td colSpan={2}>Total registered credit hours</td>
                <td>{registration.totalCreditHours}</td>
              </tr>
            </tfoot>
          </table>

          <div className="actions">
            <Link to="/my-courses" className="btn-secondary">View a course's lecture, tutorial and lab details</Link>
          </div>
        </>
      )}
    </section>
  );
}
