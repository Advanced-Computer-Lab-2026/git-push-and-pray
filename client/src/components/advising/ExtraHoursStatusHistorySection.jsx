import { useEffect, useState } from 'react';
import { getExtraHoursStatusHistory } from '../../services/extraHoursStatusHistoryService';
import { useAuth } from '../../context/AuthContext';
import { ROLES } from '../../constants/roles';
import ExtraHoursReversalPanel from './ExtraHoursReversalPanel';
import LoadingState from '../common/LoadingState';
import ExtraHoursPagination from '../common/ExtraHoursPagination';
import './ExtraHoursStatusHistorySection.css';

const PAGE_SIZE = 5;

// Req 95: Advising Student / Advisor / Coordinator views the status and decision history of an extra-hours request.
// The history shows the Coordinator decision and whether the request is:
// Awaiting Payment Choice, Paid, Deferred to Next Installment, Failed, Cancelled or Refunded.

const money = (value, currency = 'EGP') =>
  new Intl.NumberFormat('en-GB', { style: 'currency', currency, maximumFractionDigits: 2 }).format(value ?? 0);

const dateFormatter = new Intl.DateTimeFormat('en-GB', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});
const formatDate = (value) => {
  const date = new Date(value);
  return value && !Number.isNaN(date.getTime()) ? dateFormatter.format(date) : '—';
};

const DECISION_TONE = {
  Approved: 'success',
  Rejected: 'danger',
  Pending: 'warning',
};

const STATUS_TONE = {
  'Awaiting Payment Choice': 'warning',
  Paid: 'success',
  'Deferred to Next Installment': 'info',
  Failed: 'danger',
  Cancelled: 'warning',
  Refunded: 'muted',
  Withdrawn: 'muted',
  Rejected: 'danger',
  'Pending Approval': 'warning',
};

function useOptionalAuthUser() {
  try {
    return useAuth()?.user || null;
  } catch {
    return null;
  }
}

export default function ExtraHoursStatusHistorySection({
  studentIdFilter = '',
  showStudentSearch = false,
  refreshTrigger = 0,
  hideEmbeddedReversal = false,
}) {
  const user = useOptionalAuthUser();
  const [localRefresh, setLocalRefresh] = useState(0);
  const canReverseCharges =
    !hideEmbeddedReversal &&
    showStudentSearch &&
    (user?.role === ROLES.COORDINATOR || user?.role === ROLES.ADMINISTRATOR);
  const [searchInput, setSearchInput] = useState(studentIdFilter);
  const [appliedStudentId, setAppliedStudentId] = useState(studentIdFilter);
  const [requests, setRequests] = useState([]);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    setSearchInput(studentIdFilter);
    setAppliedStudentId(studentIdFilter);
  }, [studentIdFilter]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');

    const params = appliedStudentId ? { studentId: appliedStudentId } : {};
    getExtraHoursStatusHistory(params)
      .then((data) => {
        if (active) {
          setRequests(data || []);
          setPage(1);
        }
      })
      .catch((err) => {
        if (active) {
          setError(
            err?.response?.data?.message ||
              'Could not load the extra-hours status and decision history.',
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [appliedStudentId, refreshTrigger, localRefresh]);

  const handleFilterSubmit = (event) => {
    event.preventDefault();
    setAppliedStudentId(searchInput.trim());
  };

  const totalPages = Math.max(1, Math.ceil(requests.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedRequests = requests.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  return (
    <>
      {canReverseCharges && (
        <ExtraHoursReversalPanel onReversed={() => setLocalRefresh((n) => n + 1)} />
      )}
      <section
        className="ehsh-section"
        aria-labelledby="ehsh-heading"
        data-testid="ehsh-section"
      >
      <header className="ehsh-header">
        <div>
          <p className="ehsh-eyebrow">Extra-Hours Audit Trail</p>
          <h2 id="ehsh-heading">Extra-Hours Status & Decision History</h2>
          <p className="ehsh-subtitle">
            Coordinator decisions and chronological status history showing whether each request is Awaiting Payment
            Choice, Paid, Deferred to Next Installment, Failed, Cancelled or Refunded.
          </p>
        </div>

        {showStudentSearch && (
          <form onSubmit={handleFilterSubmit} className="ehsh-search-form">
            <input
              type="text"
              placeholder="Filter by Student ID (e.g. 49-10010)"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              className="ehsh-search-input"
              aria-label="Filter by Student ID"
            />
            <button type="submit" className="btn-secondary ehsh-search-btn">
              Filter
            </button>
            {appliedStudentId && (
              <button
                type="button"
                className="btn-secondary ehsh-search-btn"
                onClick={() => {
                  setSearchInput('');
                  setAppliedStudentId('');
                }}
              >
                Clear
              </button>
            )}
          </form>
        )}
      </header>

      {error && (
        <p className="ehsh-alert" role="alert">
          {error}
        </p>
      )}

      {loading ? (
        <LoadingState as="p" className="ehsh-empty" label="Loading status and decision history" />
      ) : requests.length === 0 ? (
        <div className="ehsh-empty">
          <p>No extra-hours requests found.</p>
        </div>
      ) : (
        <>
          <div className="ehsh-cards">
            {pagedRequests.map((req) => {
              const decisionTone = DECISION_TONE[req.coordinatorDecision] || 'muted';
            const statusTone = STATUS_TONE[req.currentStatus] || 'muted';
            const courseList = (req.courses || [])
              .map((c) => `${c.code} (${c.creditHours} h)`)
              .join(', ');

            return (
              <article
                key={req.id}
                className="ehsh-card"
                data-testid={`ehsh-card-${req.id}`}
              >
                <div className="ehsh-card__top">
                  <div>
                    <div className="ehsh-card__student">
                      <strong>{req.student?.fullName}</strong>
                      <span className="ehsh-card__student-id">({req.student?.studentId})</span>
                      {req.termLabel && <span className="ehsh-card__term">· {req.termLabel}</span>}
                    </div>
                    <p className="ehsh-card__courses">
                      {courseList} — <strong>{req.totalHours} h</strong> ·{' '}
                      <strong>{money(req.totalCost, req.currency)}</strong>
                    </p>
                  </div>

                  <div className="ehsh-badges">
                    <div className="ehsh-badge-group">
                      <span className="ehsh-badge-label">Coordinator Decision</span>
                      <span
                        className={`ehsh-badge ehsh-badge--${decisionTone}`}
                        data-testid={`ehsh-decision-${req.id}`}
                      >
                        {req.coordinatorDecision}
                      </span>
                    </div>

                    <div className="ehsh-badge-group">
                      <span className="ehsh-badge-label">Request Status</span>
                      <span
                        className={`ehsh-badge ehsh-badge--${statusTone}`}
                        data-testid={`ehsh-status-${req.id}`}
                      >
                        {req.currentStatus}
                      </span>
                    </div>
                  </div>
                </div>

                {req.coordinatorNote && (
                  <p className="ehsh-note">
                    <strong>Coordinator Note:</strong> {req.coordinatorNote}
                  </p>
                )}

                <ol className="ehsh-timeline" aria-label="Decision and status timeline">
                  {(req.history || []).map((event, idx) => {
                    const evTone = STATUS_TONE[event.status] || 'muted';
                    return (
                      <li key={idx} className="ehsh-timeline__item">
                        <span className={`ehsh-dot ehsh-dot--${evTone}`} aria-hidden="true" />
                        <div className="ehsh-timeline__body">
                          <div className="ehsh-timeline__head">
                            <span className="ehsh-timeline__title">{event.title}</span>
                            <span className={`ehsh-pill ehsh-pill--${evTone}`}>{event.status}</span>
                          </div>
                          <p className="ehsh-timeline__detail">{event.detail}</p>
                          <span className="ehsh-timeline__meta">
                            {event.actor} · {formatDate(event.occurredAt)}
                          </span>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              </article>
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
      </section>
    </>
  );
}
