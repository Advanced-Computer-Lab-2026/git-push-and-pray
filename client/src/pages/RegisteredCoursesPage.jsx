import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import DataTable from '../components/common/DataTable';
import { EmptyState, ErrorState, LoadingSkeleton } from '../components/common/States';
import { getMyRegisteredCourses } from '../services/weeklyScheduleService';
import './catalogue/ScheduleTemplates.css';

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
      <h1>My registered courses</h1>

      {loading && <LoadingSkeleton lines={4} label="Loading your courses" />}
      {error && <ErrorState title="Courses unavailable" message={error} />}
      {!loading && !error && !registration && <EmptyState title="No registered courses yet" description="Courses you register for appear here." />}

      {registration && (
        <>
          <p className="hint">
            {termLabel(registration.term)}
            {registration.groupNumber ? ` · Group ${registration.groupNumber}` : ''}
            {` · ${registration.courseCount} courses · ${registration.totalCreditHours} credit hours`}
          </p>

          <DataTable
            caption="Registered courses"
            rows={registration.courses}
            getRowKey={(course) => course.courseCode}
            pageSize={15}
            columns={[
              { key: 'courseCode', header: 'Course code' },
              { key: 'courseName', header: 'Course name' },
              { key: 'creditHours', header: 'Credit hours' },
            ]}
          />
          <p className="total-row">
            <span>Total registered credit hours</span>
            <span>{registration.totalCreditHours}</span>
          </p>

          <div className="actions">
            <Link to="/my-courses" className="btn-secondary">View a course's lecture, tutorial and lab details</Link>
          </div>
        </>
      )}
    </section>
  );
}
