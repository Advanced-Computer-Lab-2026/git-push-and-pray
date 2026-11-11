import Badge from '../common/Badge';
import DataTable from '../common/DataTable';
import StatusChip from '../common/StatusChip';
import { EmptyState } from '../common/States';

const formatDate = (dateStr) => {
  if (!dateStr) return 'N/A';
  return new Date(dateStr).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
};

const isDeadlinePassed = (deadlineStr) => {
  if (!deadlineStr) return false;
  return new Date(deadlineStr).getTime() < Date.now();
};

const deadline = (value) => (
  <>
    {formatDate(value)}{' '}
    <StatusChip tone={isDeadlinePassed(value) ? 'error' : 'success'}>
      {isDeadlinePassed(value) ? 'Closed' : 'Open'}
    </StatusChip>
  </>
);

export default function TermList({ terms, onEdit, onDelete, onAddNew }) {
  const columns = [
    {
      key: 'term',
      header: 'Term',
      render: (term) => <strong>{term.season} {term.academicYear}</strong>,
    },
    {
      key: 'status',
      header: 'Status',
      render: (term) => <Badge variant={term.status === 'Active' ? 'active' : 'upcoming'}>{term.status}</Badge>,
    },
    {
      key: 'duration',
      header: 'Term duration',
      render: (term) => `${formatDate(term.dates?.termStart)} to ${formatDate(term.dates?.termEnd)}`,
    },
    {
      key: 'teaching',
      header: 'Teaching period',
      render: (term) => `${formatDate(term.dates?.teachingStart)} to ${formatDate(term.dates?.teachingEnd)}`,
    },
    { key: 'advising', header: 'Advising deadline', render: (term) => deadline(term.dates?.advisingDeadline) },
    { key: 'swap', header: 'Swap deadline', render: (term) => deadline(term.dates?.normalSwapDeadline) },
  ];
  if (onEdit && onDelete) {
    columns.push({
      key: 'actions',
      header: 'Actions',
      render: (term) => (
        <div className="row-actions">
          <button type="button" className="btn-secondary btn-sm" onClick={() => onEdit(term)}>
            Edit
          </button>
          <button type="button" className="btn-danger btn-sm" onClick={() => onDelete(term._id)}>
            Delete
          </button>
        </div>
      ),
    });
  }

  return (
    <div>
      <div className="section-head">
        <div>
          <h2>Academic Terms &amp; Registration Deadlines</h2>
          <p className="field-hint">Define terms, teaching intervals, and advising/swap deadlines.</p>
        </div>
        {onAddNew && (
          <button type="button" className="btn-primary" onClick={onAddNew}>
            + Create Academic Term
          </button>
        )}
      </div>

      {(!terms || terms.length === 0) ? (
        <EmptyState
          title="No academic terms created yet."
          action={onAddNew && <button type="button" className="btn-primary" onClick={onAddNew}>+ Create First Academic Term</button>}
        />
      ) : (
        <DataTable columns={columns} rows={terms} getRowKey={(term) => term._id} caption="Academic terms" pageSize={10} />
      )}
    </div>
  );
}
