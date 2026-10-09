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

export default function StudentDetailsModal({ student, onClose }) {
  return (
    <Modal isOpen={Boolean(student)} onClose={onClose} title={student?.fullName || 'Student details'}>
      {student && (
        <dl className="student-details-list">
          {detailFields.map(([label, field]) => (
            <div className="student-details-item" key={field}>
              <dt>{label}</dt>
              <dd>{student[field] ?? '—'}</dd>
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
    </Modal>
  );
}
