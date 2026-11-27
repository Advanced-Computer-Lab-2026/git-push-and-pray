import Modal from '../common/Modal';
import StudentAccountActions from './StudentAccountActions';
import { Link } from 'react-router-dom';
import AdvisingOverview from '../advising/AdvisingOverview';
import ScheduleActivityHistoryPanel from './ScheduleActivityHistoryPanel';

const dateFormat = new Intl.DateTimeFormat('en-GB', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Cairo',
});

const DIRECTORY_BACK = { back: { to: '/students', label: 'Back to Student Directory' } };

export default function StudentDetailsModal({
  student,
  onClose,
  onAccountStatusChange,
  canViewRecords = false,
  canViewScheduleHistory = canViewRecords,
}) {
  if (!student) return null;
  const date = new Date(student.lastUpdatedAt || NaN);
  const fields = [
    ['GUC email', student.email, true],
    ['Student ID', student.studentId],
    ['Student type', student.studentType],
    ['Major', student.major],
    ['Current semester', student.currentSemester],
    ...(student.studentType === 'Advising Student'
      ? [['Assigned advisor', student.advisor
        ? typeof student.advisor === 'object'
          ? `Assigned Advisor: ${student.advisor.name || student.advisor.fullName}${student.advisor.email ? ` (${student.advisor.email})` : ''}`
          : student.advisorEmail
            ? `${student.advisor} (${student.advisorEmail})`
            : student.advisor
        : 'No advisor assigned yet']]
      : []),
    ['Academic standing', student.academicStanding],
    ['Workflow status', student.workflowStatus],
    ['Account status', <span className={`student-account-status student-account-status-${student.accountStatus || 'unknown'}`}>
      {student.accountStatus || 'Unknown'}
    </span>],
    ['Last updated', Number.isNaN(date.getTime()) ? null : <time dateTime={date.toISOString()}>{dateFormat.format(date)}</time>],
  ];
  if (student.blockingStep && !['none', '—'].includes(student.blockingStep.toLowerCase())) {
    fields.push(['Blocking step', student.blockingStep, true]);
  }

  return (
    <Modal isOpen onClose={onClose} title={student.fullName || 'Student details'} className="normal-student-dialog">
      <dl className="normal-student-fields">
        {fields.map(([label, value, wide]) => (
          <div key={label} className={wide ? 'normal-student-wide' : undefined}>
            <dt>{label}</dt>
            <dd>{value ?? '—'}</dd>
          </div>
        ))}
      </dl>
      {student.studentType === 'Advising Student' && student.userId && (
        <AdvisingOverview studentId={student.userId} />
      )}
      {canViewScheduleHistory && student.studentType === 'Advising Student' && (student.studentId || student.userId) && (
        <ScheduleActivityHistoryPanel studentId={student.studentId || student.userId} />
      )}
      {canViewRecords && student.studentType === 'Advising Student' && student.userId && (
        <nav className="student-record-links" aria-label="Student records">
          <Link to={`/academic-history/${student.userId}`} state={DIRECTORY_BACK} className="btn-secondary">Academic history</Link>
          <Link to={`/transcript/${student.userId}`} state={DIRECTORY_BACK} className="btn-secondary">Transcript</Link>
          <Link to={`/draft-courses/${student.userId}`} state={DIRECTORY_BACK} className="btn-secondary">Draft courses</Link>
          <Link to={`/slot-management/${student.userId}`} className="btn-secondary">Manage slots</Link>
          <Link to={`/schedule-validation/${student.userId}`} className="btn-secondary">Validate schedule</Link>
        </nav>
      )}
      {onAccountStatusChange && (
        <StudentAccountActions
          student={student}
          onAccountStatusChange={onAccountStatusChange}
        />
      )}
    </Modal>
  );
}
