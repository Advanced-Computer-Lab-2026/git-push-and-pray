// client/src/pages/AcademicHistory.jsx
// Req 54: an Advising Student sees their own academic history; Advisors and Coordinators open
// a student's history from that student's details (/academic-history/:studentId).
import { useEffect, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { getAcademicHistory } from '../services/academicRecordsService';
import { useAuth } from '../context/AuthContext';
import { ROLES } from '../constants/roles';
import RecordsBackLink, { useBackHere } from '../components/students/RecordsBackLink';
import './catalogue/ScheduleTemplates.css';
import PageHero from '../components/common/PageHero';
import LoadingState from '../components/common/LoadingState';

export default function AcademicHistoryPage() {
  const { studentId: routeStudentId } = useParams();
  const { user } = useAuth();
  const isAdvisingStudent = user?.role === ROLES.ADVISING_STUDENT;
  const studentId = isAdvisingStudent ? user.id || user._id : routeStudentId;
  const backHere = useBackHere('Back to academic history');
  const listPath = user?.role === ROLES.COORDINATOR ? '/students' : '/advisor/students';

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!studentId) return undefined;
    let active = true;
    setLoading(true);
    setError('');
    getAcademicHistory(studentId)
      .then((history) => active && setData(history))
      .catch((err) => {
        if (!active) return;
        setData(null);
        setError(err.message);
      })
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [studentId]);

  // An advising student only has their own history (Req 54): /academic-history/<other id> goes
  // to /academic-history instead of showing their own data under someone else's URL.
  if (isAdvisingStudent && routeStudentId) return <Navigate to="/academic-history" replace />;

  return (
    <section className="page template-page">
      <RecordsBackLink />
      <PageHero
        title={isAdvisingStudent ? 'My academic history' : 'Academic history'}
      />

      {!studentId && (
        <p className="hint">
          Open a student from the <Link to={listPath}>student list</Link> to view their academic history.
        </p>
      )}

      {loading && <LoadingState as="p" compact className="hint" label="Loading academic history" />}
      {error && <p className="alert error">{error}</p>}

      {data && (
        <>
          <p className="hint">
            {!isAdvisingStudent && data.fullName ? `${data.fullName} · ` : ''}
            {data.studentNumber ? `${data.studentNumber} · ` : ''}
            Major: {data.major || '—'} · Current semester: {data.currentSemester ?? '—'} · GPA:{' '}
            {data.gpa ?? '—'} · Completed hours: {data.completedHours} · Advisor:{' '}
            {data.advisor?.fullName || 'Not assigned'}
          </p>

          <div className="actions">
            <Link
              to={isAdvisingStudent ? '/transcript' : `/transcript/${studentId}`}
              state={{ back: backHere }}
              className="btn-secondary"
            >
              View transcript by academic year
            </Link>
            <Link
              to={isAdvisingStudent ? '/roadmap' : `/roadmap/${studentId}`}
              state={{ back: backHere }}
              className="btn-secondary"
            >
              View degree roadmap
            </Link>
          </div>

          <h2>Completed courses</h2>
          <CourseTable
            rows={data.completed}
            columns={['Code', 'Name', 'Credit hours', 'Grade', 'Term']}
            render={(row) => [row.code, row.name, row.creditHours, row.grade || '—', row.term]}
          />

          <h2>Current courses</h2>
          <CourseTable
            rows={data.current}
            columns={['Code', 'Name', 'Credit hours', 'Term']}
            render={(row) => [row.code, row.name, row.creditHours, row.term]}
          />

          <h2>Remaining courses</h2>
          <CourseTable
            rows={data.remaining}
            columns={['Code', 'Name', 'Credit hours', 'Prerequisites', 'Offering season']}
            render={(row) => [
              row.code,
              row.name,
              row.creditHours,
              row.prerequisites?.length ? row.prerequisites.map((p) => p.code).join(', ') : 'None',
              row.offeringSeasons?.length ? row.offeringSeasons.join(', ') : '—',
            ]}
          />
        </>
      )}
    </section>
  );
}

function CourseTable({ rows, columns, render }) {
  if (!rows || rows.length === 0) return <p className="hint">None</p>;
  return (
    <table>
      <thead>
        <tr>
          {columns.map((column) => (
            <th key={column}>{column}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row, index) => (
          <tr key={`${row.code}-${row.term || index}`}>
            {render(row).map((cell, cellIndex) => (
              <td key={columns[cellIndex]}>{cell}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
