import { useState } from 'react';
import { Link } from 'react-router-dom';
import Modal from '../common/Modal';

const formatDate = (value) => {
  if (!value) return '—';

  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString();
};

const detailFields = [
  ['GUC email', 'email'],
  ['Student ID', 'studentId'],
  ['Student type', 'studentType'],
  ['Major', 'major'],
  ['Current semester', 'currentSemester'],
  ['Assigned advisor', 'advisor'],
  ['Academic standing', 'academicStanding'],
  ['Account status', 'accountStatus'],
  ['Workflow status', 'workflowStatus'],
  ['Blocking step', 'blockingStep'],
];

const DIRECTORY_BACK = { back: { to: '/students', label: 'Back to Student Directory' } };

export default function StudentDetailsModal({ student, onClose, onAccountStatusChange, canViewRecords = false }) {
  const [updating, setUpdating] = useState(false);
  const [error, setError] = useState('');

  const toggleAccountStatus = async () => {
    setUpdating(true);
    setError('');
    try {
      const nextStatus = student.accountStatus === 'active' ? 'inactive' : 'active';
      await onAccountStatusChange(student, nextStatus);
    } catch {
      setError('Unable to update account status.');
    } finally {
      setUpdating(false);
    }
  };

  return (
    <Modal isOpen={Boolean(student)} onClose={onClose} title={student?.fullName || 'Student details'}>
      {student && (
        <dl className="student-details-list">
          {/* Normal students have no advisor (Reqs 4, 6, 14), so the field is hidden for them */}
          {detailFields.filter(([, field]) => field !== 'advisor' || student.studentType === 'Advising Student').map(([label, field]) => (
            <div className="student-details-item" key={field}>
              <dt>{label}</dt>
              <dd>
                {field === 'accountStatus' ? (
                  <span className={`student-account-status student-account-status-${student.accountStatus || 'unknown'}`}>
                    {student.accountStatus || 'Unknown'}
                  </span>
                ) : field === 'advisor' ? (
                  student.advisor ? (
                    typeof student.advisor === 'object' ? (
                      `Assigned Advisor: ${student.advisor.name || student.advisor.fullName} (${student.advisor.email})`
                    ) : student.advisorEmail ? (
                      `Assigned Advisor: ${student.advisor} (${student.advisorEmail})`
                    ) : (
                      student.advisor
                    )
                  ) : (
                    'No advisor assigned yet'
                  )
                ) : (
                  student[field] ?? '—'
                )}
              </dd>
            </div>
          ))}
          <div className="student-details-item">
            <dt>Last updated</dt>
            <dd>
              <time dateTime={student.lastUpdatedAt || undefined}>
                {formatDate(student.lastUpdatedAt)}
              </time>
            </dd>
          </div>
        </dl>
      )}
      {/* Reqs 54-56: Coordinators may open any advising student's academic records */}
      {student && canViewRecords && student.studentType === 'Advising Student' && student.userId && (
        <nav className="student-record-links" aria-label="Student records">
          <Link to={`/academic-history/${student.userId}`} state={DIRECTORY_BACK} className="btn-secondary">Academic history</Link>
          <Link to={`/transcript/${student.userId}`} state={DIRECTORY_BACK} className="btn-secondary">Transcript</Link>
        </nav>
      )}
      {student && onAccountStatusChange && (
        <div className="student-account-actions">
          {error && <p role="alert">{error}</p>}
          <button
            type="button"
            className={student.accountStatus === 'active' ? 'btn-danger' : 'btn-primary'}
            onClick={toggleAccountStatus}
            disabled={updating}
          >
            {updating ? 'Updating…' : student.accountStatus === 'active' ? 'Deactivate account' : 'Activate account'}
          </button>
        </div>
      )}
    </Modal>
  );
}
