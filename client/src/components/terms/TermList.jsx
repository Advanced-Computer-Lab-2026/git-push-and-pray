import { useEffect, useState } from 'react';
import Badge from '../common/Badge';
import ExtraHoursPagination from '../common/ExtraHoursPagination';

const PAGE_SIZE = 6;

export default function TermList({ terms, onEdit, onDelete, onAddNew }) {
  const [page, setPage] = useState(1);

  useEffect(() => {
    setPage(1);
  }, [terms?.length]);

  const safeTerms = Array.isArray(terms) ? terms : [];
  const totalPages = Math.max(1, Math.ceil(safeTerms.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedTerms = safeTerms.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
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

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
        <div>
          <h2 style={{ fontSize: '1.25rem', fontWeight: 700, color: 'var(--text-primary)' }}>
            Academic Terms & Registration Deadlines
          </h2>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>
            Define terms, teaching intervals, and advising/swap deadlines.
          </p>
        </div>
        {onAddNew && (
          <button type="button" className="btn-primary" onClick={onAddNew}>
            + Create Academic Term
          </button>
        )}
      </div>

      {(!terms || terms.length === 0) ? (
        <div className="card" style={{ textAlign: 'center', padding: '3rem 1.5rem' }}>
          <p style={{ color: 'var(--text-muted)', fontSize: '1.05rem', marginBottom: '1rem' }}>
            No academic terms created yet.
          </p>
          {onAddNew && (
            <button type="button" className="btn-primary" style={{ margin: '0 auto' }} onClick={onAddNew}>
              + Create First Academic Term
            </button>
          )}
        </div>
      ) : (
        <>
          <div className="cards-grid">
            {pagedTerms.map((term) => {
              const advisingClosed = isDeadlinePassed(term.dates?.advisingDeadline);
            const swapClosed = isDeadlinePassed(term.dates?.normalSwapDeadline);

            return (
              <div key={term._id} className="card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '1rem' }}>
                  <div>
                    <h3 style={{ fontSize: '1.2rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                      {term.season} {term.academicYear}
                    </h3>
                    <div style={{ display: 'flex', gap: '0.4rem', marginTop: '0.4rem' }}>
                      <Badge variant={{ Active: 'active', Completed: 'core' }[term.status] || 'upcoming'}>
                        {term.status}
                      </Badge>
                    </div>
                  </div>
                  {onEdit && onDelete && (
                  <div style={{ display: 'flex', gap: '0.5rem' }}>
                    <button
                      type="button"
                      className="btn-secondary btn-sm"
                      onClick={() => onEdit(term)}
                      title="Edit Term"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      className="btn-danger btn-sm"
                      onClick={() => onDelete(term)}
                      title="Delete Term"
                    >
                      Delete
                    </button>
                  </div>
                  )}
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', fontSize: '0.88rem' }}>
                  <div style={{ background: 'var(--bg-surface-elevated)', padding: '0.75rem', borderRadius: '8px', border: '1px solid var(--border-subtle)' }}>
                    <div style={{ fontWeight: 600, color: 'var(--text-primary)', marginBottom: '0.25rem' }}>
                      Term Duration:
                    </div>
                    <div style={{ color: 'var(--text-body)' }}>
                      {formatDate(term.dates?.termStart)} &rarr; {formatDate(term.dates?.termEnd)}
                    </div>
                  </div>

                  <div style={{ background: 'var(--bg-surface-elevated)', padding: '0.75rem', borderRadius: '8px', border: '1px solid var(--border-subtle)' }}>
                    <div style={{ fontWeight: 600, color: 'var(--text-primary)', marginBottom: '0.25rem' }}>
                      Teaching Period:
                    </div>
                    <div style={{ color: 'var(--text-body)' }}>
                      {formatDate(term.dates?.teachingStart)} &rarr; {formatDate(term.dates?.teachingEnd)}
                    </div>
                  </div>

                  <div style={{ borderTop: '1px dashed var(--border-subtle)', paddingTop: '0.75rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.4rem' }}>
                      <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>Advising Deadline:</span>
                      <span style={{ fontSize: '0.75rem', fontWeight: 700, color: advisingClosed ? '#c22f4a' : '#0f8a5f' }}>
                        {advisingClosed ? '● Blocked (Closed)' : '● Open'}
                      </span>
                    </div>
                    <div style={{ color: 'var(--text-body)' }}>
                      {formatDate(term.dates?.advisingDeadline)}
                    </div>
                  </div>

                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.4rem' }}>
                      <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>Swap Deadline:</span>
                      <span style={{ fontSize: '0.75rem', fontWeight: 700, color: swapClosed ? '#c22f4a' : '#0f8a5f' }}>
                        {swapClosed ? '● Blocked (Closed)' : '● Open'}
                      </span>
                    </div>
                    <div style={{ color: 'var(--text-body)' }}>
                      {formatDate(term.dates?.normalSwapDeadline)}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
          </div>
          <ExtraHoursPagination
            page={safePage}
            totalPages={totalPages}
            onPageChange={setPage}
            variant="card"
          />
        </>
      )}
    </div>
  );
}
