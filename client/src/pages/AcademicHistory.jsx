// client/src/pages/AcademicHistory.jsx
// Req 54: an Advising Student sees their own academic history; Advisors and Coordinators open
// a student's history from that student's details (/academic-history/:studentId).
import { useEffect, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { getAcademicHistory } from '../services/academicRecordsService';
import { useAuth } from '../context/AuthContext';
import { ROLES } from '../constants/roles';
import RecordsBackLink, { useBackHere } from '../components/students/RecordsBackLink';
import DataTable from '../components/common/DataTable';
import { EmptyState, ErrorState, LoadingSkeleton } from '../components/common/States';
import './RecordsPages.css';

// One accordion group per course status; wide tables stack on phones and page with "View more".
function CourseGroup({ title, rows, columns, open = false }) {
  const count = rows?.length || 0;
  return (
    <details className="records-group" open={open}>
      <summary>
        <h2>{title}</h2>
        <span className="records-count">{count}</span>
      </summary>
      {count === 0 ? (
        <EmptyState title="None" />
      ) : (
        <DataTable
          columns={columns}
          rows={rows}
          getRowKey={(row, index) => `${row.code}-${row.term || index}`}
          caption={title}
          pageSize={10}
        />
      )}
    </details>
  );
}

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
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    document.title = 'Academic history · GUC Schedule';
  }, []);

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
  }, [studentId, reloadKey]);

  // An advising student only has their own history (Req 54): /academic-history/<other id> goes
  // to /academic-history instead of showing their own data under someone else's URL.
  if (isAdvisingStudent && routeStudentId) return <Navigate to="/academic-history" replace />;

  return (
    <section className="records-page">
      <RecordsBackLink />
      <header className="page-header-container">
        <div className="page-title-group">
          <h1>{isAdvisingStudent ? 'My academic history' : 'Academic history'}</h1>
          {data && (
            <p className="page-subtitle">
              {!isAdvisingStudent && data.fullName ? `${data.fullName} · ` : ''}
              {data.studentNumber || ''}
            </p>
          )}
        </div>
        {data && (
          <Link
            to={isAdvisingStudent ? '/transcript' : `/transcript/${studentId}`}
            state={{ back: backHere }}
            className="btn-primary"
          >
            View transcript by academic year
          </Link>
        )}
      </header>

      {!studentId && (
        <p className="muted">
          Open a student from the <Link to={listPath}>student list</Link> to view their academic history.
        </p>
      )}

      {loading && <LoadingSkeleton lines={6} label="Loading academic history" />}
      {error && <ErrorState title="Academic history unavailable" message={error} onRetry={() => setReloadKey((key) => key + 1)} />}

      {data && (
        <>
          <p className="stat-row">
            <span>Major: {data.major || 'Not set'}</span>
            <span>Current semester: {data.currentSemester ?? 'Not set'}</span>
            <span>GPA: {data.gpa ?? 'Not set'}</span>
            <span>Completed hours: {data.completedHours}</span>
            <span>Advisor: {data.advisor?.fullName || 'Not assigned'}</span>
          </p>

          <CourseGroup
            title="Completed courses"
            open
            rows={data.completed}
            columns={[
              { key: 'code', header: 'Code' },
              { key: 'name', header: 'Name' },
              { key: 'creditHours', header: 'Credit hours' },
              { key: 'grade', header: 'Grade', render: (row) => row.grade || '' },
              { key: 'term', header: 'Term' },
            ]}
          />
          <CourseGroup
            title="Current courses"
            open
            rows={data.current}
            columns={[
              { key: 'code', header: 'Code' },
              { key: 'name', header: 'Name' },
              { key: 'creditHours', header: 'Credit hours' },
              { key: 'term', header: 'Term' },
            ]}
          />
          <CourseGroup
            title="Remaining courses"
            rows={data.remaining}
            columns={[
              { key: 'code', header: 'Code' },
              { key: 'name', header: 'Name' },
              { key: 'creditHours', header: 'Credit hours' },
              {
                key: 'prerequisites',
                header: 'Prerequisites',
                render: (row) => (row.prerequisites?.length ? row.prerequisites.map((p) => p.code).join(', ') : 'None'),
              },
              {
                key: 'offeringSeasons',
                header: 'Offering season',
                render: (row) => (row.offeringSeasons?.length ? row.offeringSeasons.join(', ') : ''),
              },
            ]}
          />
        </>
      )}
    </section>
  );
}
