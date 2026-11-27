export const STATUS_BADGE = {
  Pending: 'upcoming',
  Approved: 'active',
  Rejected: 'elective',
  Withdrawn: 'core',
};

export const TYPE_LABEL = { lecture: 'Lecture', tutorial: 'Tutorial', lab: 'Lab' };

const dateTimeFormatter = new Intl.DateTimeFormat('en-GB', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

export function formatDateTime(value) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : dateTimeFormatter.format(date);
}

export function slotText(slot) {
  if (!slot) return '—';
  const location = slot.room ? ` · ${slot.room}` : '';
  return `${slot.day} ${slot.startTime}–${slot.endTime}${location}`;
}

export function SlotChangeTable({ labelledBy, columns, children }) {
  return (
    <table className="sc-table" role="table" aria-labelledby={labelledBy}>
      <thead role="rowgroup">
        <tr role="row">
          {columns.map((column) => <th key={column} scope="col" role="columnheader">{column}</th>)}
        </tr>
      </thead>
      <tbody role="rowgroup">{children}</tbody>
    </table>
  );
}

export function SlotChangeCell({ label, className, children }) {
  return (
    <td role="cell" className={className}>
      {label && <span className="sc-mobile-label" aria-hidden="true">{label}</span>}
      {children}
    </td>
  );
}

export function SlotChangeNote({ note }) {
  if (!note) return '—';
  if (note.length <= 120) return note;

  return (
    <details className="sc-note-disclosure">
      <summary>
        <span className="sc-note-preview">{note.slice(0, 117).trimEnd()}…</span>
        <span className="sc-note-toggle sc-note-collapsed">Read full note</span>
        <span className="sc-note-toggle sc-note-expanded">Collapse note</span>
      </summary>
      <span>{note}</span>
    </details>
  );
}

export function SlotChangeResponse({ response }) {
  if (!response) return '—';
  return (
    <div className="sc-response">
      {response.approvedSlot && (
        <span>New slot <strong>{slotText(response.approvedSlot)}</strong></span>
      )}
      {response.note && <SlotChangeNote note={response.note} />}
      <span className="sc-cell-sub">
        {response.respondedBy?.fullName || 'Staff'} · {formatDateTime(response.respondedAt)}
      </span>
    </div>
  );
}
