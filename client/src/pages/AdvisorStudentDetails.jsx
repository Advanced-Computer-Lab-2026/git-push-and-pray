import { useState, useEffect } from 'react';
import { useParams, Link, useLocation, useSearchParams } from 'react-router-dom';
import apiClient from '../services/apiClient';
import StatusChip from '../components/common/StatusChip';
import { ErrorState, LoadingSkeleton } from '../components/common/States';

const STATUS_TONES = {
  Processed: 'success',
  Draft: 'warning',
  'Pending Approval': 'info',
  'Ready for Student Review': 'info',
  Reopened: 'error',
};
const Badge = ({ status }) => <StatusChip tone={STATUS_TONES[status] || 'neutral'}>{status}</StatusChip>;

function Field({ label, children }) {
  return (
    <div className="detail-field">
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

export default function AdvisorStudentDetails() {
  const { studentId } = useParams();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const backToList = `/advisor/students${searchParams.toString() ? '?' + searchParams.toString() : ''}`;
  const [student, setStudent] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    document.title = 'Student details · GUC Schedule';
  }, []);

  useEffect(() => {
    const fetchDetails = async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await apiClient.get(`/advisor/students/${studentId}`);
        setStudent(res.data.data);
      } catch (err) {
        setError(err.response?.data?.message || 'Failed to fetch student details');
      } finally {
        setLoading(false);
      }
    };

    fetchDetails();
  }, [studentId, reloadKey]);

  if (loading) {
    return (
      <section className="page">
        <LoadingSkeleton lines={6} label="Loading student details" />
      </section>
    );
  }

  if (error) {
    return (
      <section className="page">
        <ErrorState title="Student unavailable" message={error} onRetry={() => setReloadKey((key) => key + 1)} />
        {/* Every error (not only "Student not found") offers a way back */}
        <p className="state-link"><Link to={backToList}>Return to students list</Link></p>
      </section>
    );
  }

  if (!student) return null;

  // Reqs 54-55: the records pages link back to these details (keeping the list's filters).
  const recordsState = {
    back: { to: `${location.pathname}${location.search}`, label: 'Back to student details' },
  };

  return (
    <section className="page advisor-student-details">
      <Link to={backToList} className="records-back-link">← Back to students</Link>

      <header className="page-header-container">
        <div className="page-title-group">
          <h1>{student.fullName}</h1>
          <p className="page-subtitle">Student ID: {student.studentId}</p>
        </div>
        {/* Reqs 54-56, 58: records available to Advisors for any advising student */}
        <nav className="detail-actions" aria-label="Student records">
          {student.userId && (
            <>
              <Link to={`/slot-management/${student.userId}`} className="btn-primary">Manage slots</Link>
              <Link to={`/schedule-validation/${student.userId}`} className="btn-secondary">Validate schedule</Link>
              <Link to={`/academic-history/${student.userId}`} state={recordsState} className="btn-secondary">Academic history</Link>
              <Link to={`/transcript/${student.userId}`} state={recordsState} className="btn-secondary">Transcript</Link>
            </>
          )}
          <Link to={`/advising?studentId=${encodeURIComponent(student.studentId)}`} className="btn-secondary">
            Scheduling preferences
          </Link>
        </nav>
      </header>

      <div className="detail-columns">
        <section aria-labelledby="student-info-heading">
          <h2 id="student-info-heading">Student information</h2>
          <dl className="detail-list">
            <Field label="Email">{student.email}</Field>
            <Field label="Major">{student.major}</Field>
            <Field label="Faculty">{student.faculty}</Field>
            <Field label="Current semester">{student.currentSemester}</Field>
            <Field label="GPA">{student.gpa}</Field>
            <Field label="Academic standing">{student.academicStanding}</Field>
            <Field label="Enrollment status">{student.enrollmentStatus}</Field>
          </dl>
        </section>

        <section aria-labelledby="advising-info-heading">
          <h2 id="advising-info-heading">Advising information</h2>
          <dl className="detail-list">
            <Field label="Advisor">{student.advisor?.fullName || 'Unassigned'}</Field>
            <Field label="Schedule status"><Badge status={student.scheduleStatus} /></Field>
            <Field label="Advising reason">{student.advisingReason || 'N/A'}</Field>
            <Field label="Blocking step">{student.blockingStep || 'None'}</Field>
            <Field label="Last updated">
              {student.lastUpdatedAt ? new Date(student.lastUpdatedAt).toLocaleDateString('en-GB') : 'Not updated'}
            </Field>
            <Field label="Pending requests">
              {student.pendingRequestTypes?.length > 0 ? (
                <span className="chip-row">
                  {student.pendingRequestTypes.map((type, idx) => (
                    <StatusChip key={idx} tone="info">{type}</StatusChip>
                  ))}
                </span>
              ) : (
                <span className="muted">None</span>
              )}
            </Field>
          </dl>
        </section>
      </div>
    </section>
  );
}
