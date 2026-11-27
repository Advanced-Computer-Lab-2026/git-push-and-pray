import Modal from '../common/Modal';
import StudentAccountActions from './StudentAccountActions';

const dateFormat = new Intl.DateTimeFormat('en-GB', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Cairo',
});

export default function StudentDetailsModal({ student, onClose, onAccountStatusChange }) {
  if (!student) return null;
  const date = new Date(student.lastUpdatedAt || NaN);
  const fields = [
    ['GUC email', student.email, true],
    ['Student ID', student.studentId],
    ['Student type', student.studentType],
    ['Major', student.major],
    ['Current semester', student.currentSemester],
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
      {onAccountStatusChange && <StudentAccountActions student={student} onAccountStatusChange={onAccountStatusChange} />}
    </Modal>
  );
}
