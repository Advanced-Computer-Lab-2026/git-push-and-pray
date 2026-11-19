import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { listMyExitExamRequests } from '../services/exitExamService';
import './MyExitExamRequests.css';

const dateFormatter = new Intl.DateTimeFormat('en-GB', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
});

const formatDate = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : dateFormatter.format(date);
};

const apiErrorMessage = (error) =>
  error?.response?.data?.message || error?.message || 'We could not load your exit-exam requests.';

const STATUS_TONE = {
  Pending: 'pending',
  Approved: 'approved',
  Rejected: 'rejected',
};

function RequestCard({ request }) {
  const tone = STATUS_TONE[request.status] || 'pending';

  return (
    <article className="meer-card" role="listitem">
      <header className="meer-card__header">
        <div>
          <p className="meer-eyebrow">Exit-exam request</p>
          <h2>{request.course?.code || 'Course not specified'}</h2>
          {request.course?.name && <p className="meer-course-name">{request.course.name}</p>}
        </div>
        <span className={`meer-status meer-status--${tone}`}>{request.status || 'Unknown'}</span>
      </header>

      <dl className="meer-meta">
        <div>
          <dt>Submitted</dt>
          <dd>{formatDate(request.submittedAt)}</dd>
        </div>
        {request.advisor?.fullName && (
          <div>
            <dt>Submitted by</dt>
            <dd>{request.advisor.fullName}</dd>
          </div>
        )}
        {request.coordinator?.fullName && (
          <div>
            <dt>Reviewed by</dt>
            <dd>{request.coordinator.fullName}</dd>
          </div>
        )}
        {request.reviewedAt && (
          <div>
            <dt>Reviewed on</dt>
            <dd>{formatDate(request.reviewedAt)}</dd>
          </div>
        )}
      </dl>

      {request.reason && (
        <section className="meer-message">
          <h3>Advisor’s reason</h3>
          <p>{request.reason}</p>
        </section>
      )}

      <section className={`meer-response meer-response--${tone}`} aria-label="Coordinator response">
        <h3>Coordinator response</h3>
        <p>
          {request.responseNote ||
            (request.status === 'Pending'
              ? 'Your request is waiting for the Coordinator’s decision.'
              : 'No response note was provided.')}
        </p>
      </section>
    </article>
  );
}

export default function MyExitExamRequests() {
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadRequests = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const myRequests = await listMyExitExamRequests();
      if (!Array.isArray(myRequests)) {
        throw new Error('The server returned an invalid exit-exam request list.');
      }
      setRequests(myRequests);
    } catch (loadError) {
      setError(apiErrorMessage(loadError));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadRequests();
  }, [loadRequests]);

  return (
    <section className="meer-page">
      <header className="page-header-container">
        <div className="page-title-group">
          <p className="eyebrow">Advising Student · Exit-Exam Records</p>
          <h1>My Exit-Exam Requests</h1>
          <p className="page-subtitle">
            View the status of exit-exam requests submitted for you and any Coordinator response.
          </p>
        </div>
        <button type="button" className="btn-secondary btn-sm" onClick={loadRequests} disabled={loading}>
          Refresh
        </button>
      </header>

      {loading ? (
        <p className="meer-state" role="status">Loading your exit-exam requests…</p>
      ) : error ? (
        <div className="meer-state meer-state--error" role="alert">
          <p>{error}</p>
          <button type="button" className="btn-secondary btn-sm" onClick={loadRequests}>
            Retry
          </button>
        </div>
      ) : requests.length === 0 ? (
        <div className="meer-state meer-state--empty">
          <h2>No exit-exam requests</h2>
          <p>Requests your Advisor submits for you will appear here with their Coordinator decision.</p>
        </div>
      ) : (
        <div className="meer-list" role="list" aria-label="Your exit-exam requests">
          {requests.map((request) => (
            <RequestCard key={request.id} request={request} />
          ))}
        </div>
      )}

      <Link to="/dashboard" className="meer-back-link">
        ← Back to Dashboard
      </Link>
    </section>
  );
}
