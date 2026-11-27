import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Badge from '../components/common/Badge';
import Modal from '../components/common/Modal';
import {
  acceptGraduationPlan,
  listSubmittedGraduationPlans,
  rejectGraduationPlan,
} from '../services/graduationPlanService';
import './CoordinatorGraduationPlans.css';
import PageHero from '../components/common/PageHero';
import LoadingState from '../components/common/LoadingState';

const RESPONSE_NOTE_MAX = 1000;

const dateTimeFormatter = new Intl.DateTimeFormat('en-GB', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

const formatDateTime = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : dateTimeFormatter.format(date);
};

const apiErrorMessage = (error, fallback) =>
  error?.response?.data?.message || error?.message || fallback;

export default function CoordinatorGraduationPlans() {
  const [plans, setPlans] = useState([]);
  const [total, setTotal] = useState(0);
  const [searchInput, setSearchInput] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [selectedPlan, setSelectedPlan] = useState(null);
  const [responseNote, setResponseNote] = useState('');
  const [noteError, setNoteError] = useState('');
  const [decisionError, setDecisionError] = useState('');
  const [submittingDecision, setSubmittingDecision] = useState('');

  const fetchPlans = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await listSubmittedGraduationPlans(searchTerm);
      const data = result?.data;
      if (!Array.isArray(data?.plans)) {
        throw new Error('The server returned an invalid submitted-plan list.');
      }
      setPlans(data.plans);
      setTotal(Number(data.total) || 0);
    } catch (fetchError) {
      setError(apiErrorMessage(fetchError, 'Failed to load submitted graduation plans.'));
    } finally {
      setLoading(false);
    }
  }, [searchTerm]);

  useEffect(() => {
    fetchPlans();
  }, [fetchPlans]);

  const submitSearch = (event) => {
    event.preventDefault();
    setSearchTerm(searchInput.trim());
  };

  const clearSearch = () => {
    setSearchInput('');
    setSearchTerm('');
  };

  const openReview = (plan) => {
    setSelectedPlan(plan);
    setResponseNote('');
    setNoteError('');
    setDecisionError('');
    setNotice('');
  };

  const closeReview = () => {
    if (submittingDecision) return;
    setSelectedPlan(null);
    setResponseNote('');
    setNoteError('');
    setDecisionError('');
  };

  const handleDecision = async (decision) => {
    if (!selectedPlan) return;

    const note = responseNote.trim();
    if (!note) {
      setNoteError('A response note is required.');
      return;
    }
    if (note.length > RESPONSE_NOTE_MAX) {
      setNoteError(`The response note must be at most ${RESPONSE_NOTE_MAX} characters.`);
      return;
    }

    setNoteError('');
    setDecisionError('');
    setSubmittingDecision(decision);
    try {
      const result =
        decision === 'Accepted'
          ? await acceptGraduationPlan(selectedPlan.id, note)
          : await rejectGraduationPlan(selectedPlan.id, note);
      if (!result?.data?.plan?.id) {
        throw new Error('The server did not return the updated graduation plan.');
      }

      setPlans((currentPlans) => currentPlans.filter((plan) => plan.id !== selectedPlan.id));
      setTotal((currentTotal) => Math.max(0, currentTotal - 1));
      setNotice(
        decision === 'Accepted'
          ? `Accepted the graduation plan for ${selectedPlan.student?.studentId || 'the student'}. This confirms the remaining requirements can be completed within one year.`
          : `Rejected the graduation plan for ${selectedPlan.student?.studentId || 'the student'}. It has been returned to the creating Advisor as a private draft.`,
      );
      setSelectedPlan(null);
      setResponseNote('');
    } catch (submitError) {
      setDecisionError(
        apiErrorMessage(
          submitError,
          `Failed to ${decision === 'Accepted' ? 'accept' : 'reject'} the graduation plan.`,
        ),
      );
    } finally {
      setSubmittingDecision('');
    }
  };

  return (
    <section className="page cgp-page">
      <div className="cgp-topbar">
        <Link to="/dashboard" className="records-back-link">
          ← Back to Dashboard
        </Link>
        <button type="button" className="btn-secondary btn-sm" onClick={fetchPlans} disabled={loading}>
          Refresh
        </button>
      </div>

      <PageHero
        title="Graduation Plans"
        subtitle="Search by student ID, advisor name or email."
      />

      <form className="cgp-search-panel" role="search" aria-label="Search submitted graduation plans" onSubmit={submitSearch}>
        <div className="cgp-search-field">
          <label htmlFor="cgp-search">Search submitted plans</label>
          <input
            id="cgp-search"
            className="filter-control"
            type="search"
            value={searchInput}
            maxLength={120}
            onChange={(event) => setSearchInput(event.target.value)}
            placeholder="Student ID, Advisor name, or GUC email"
          />
        </div>
        <div className="cgp-search-actions">
          <button type="submit" className="btn-primary btn-sm" disabled={loading}>
            Search
          </button>
          <button
            type="button"
            className="btn-secondary btn-sm"
            onClick={clearSearch}
            disabled={loading || (!searchInput && !searchTerm)}
          >
            Clear
          </button>
        </div>
      </form>

      {notice && (
        <div className="cgp-feedback cgp-feedback--success" role="status">
          <span>{notice}</span>
          <button type="button" className="btn-sm" onClick={() => setNotice('')}>
            Dismiss
          </button>
        </div>
      )}

      {error && (
        <div className="cgp-feedback cgp-feedback--error" role="alert">
          <span>{error}</span>
          <button type="button" className="btn-secondary btn-sm" onClick={fetchPlans}>
            Retry
          </button>
        </div>
      )}

      <div className="cgp-summary" aria-live="polite">
        <span>
          {loading
            ? <LoadingState as="span" compact label="Loading submitted graduation plans" />
            : `${total} ${total === 1 ? 'submitted plan' : 'submitted plans'} found`}
        </span>
      </div>

      {!loading && !error && plans.length === 0 ? (
        <div className="cgp-empty">
          <h2>No submitted graduation plans found</h2>
          <p>
            {searchTerm
              ? 'No submitted plans match your search. Check the student ID or Advisor name/email and try again.'
              : 'Submitted graduation plans awaiting a Coordinator decision will appear here.'}
          </p>
          {searchTerm && (
            <button type="button" className="btn-secondary btn-sm" onClick={clearSearch}>
              Clear search
            </button>
          )}
        </div>
      ) : (
        !loading &&
        plans.length > 0 && (
          <div className="cgp-table-wrap">
            <table className="cgp-table">
              <thead>
                <tr>
                  <th scope="col">Student</th>
                  <th scope="col">Creating Advisor</th>
                  <th scope="col">Submitted</th>
                  <th scope="col">Status</th>
                  <th scope="col">Action</th>
                </tr>
              </thead>
              <tbody>
                {plans.map((plan) => (
                  <tr key={plan.id}>
                    <td>
                      <div className="cgp-cell-primary">{plan.student?.studentId || '—'}</div>
                      <div className="cgp-cell-sub">{plan.student?.fullName || 'Unknown student'}</div>
                    </td>
                    <td>
                      <div className="cgp-cell-primary">{plan.advisor?.fullName || '—'}</div>
                      <div className="cgp-cell-sub">{plan.advisor?.email || ''}</div>
                    </td>
                    <td>{formatDateTime(plan.submittedAt)}</td>
                    <td>
                      <Badge variant="submitted" className="cgp-submitted-badge">
                        {plan.status || 'Submitted'}
                      </Badge>
                    </td>
                    <td>
                      <button type="button" className="btn-secondary btn-sm" onClick={() => openReview(plan)}>
                        Review
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      )}

      <Modal
        isOpen={Boolean(selectedPlan)}
        onClose={closeReview}
        title={
          selectedPlan
            ? `Review Graduation Plan · ${selectedPlan.student?.studentId || 'Student'}`
            : 'Review Graduation Plan'
        }
        footer={
          selectedPlan && (
            <>
              <button type="button" className="btn-secondary" onClick={closeReview} disabled={Boolean(submittingDecision)}>
                Cancel
              </button>
              <button
                type="button"
                className="btn-danger"
                onClick={() => handleDecision('Rejected')}
                disabled={Boolean(submittingDecision)}
              >
                {submittingDecision === 'Rejected' ? 'Rejecting…' : 'Reject'}
              </button>
              <button
                type="button"
                className="btn-primary"
                onClick={() => handleDecision('Accepted')}
                disabled={Boolean(submittingDecision)}
              >
                {submittingDecision === 'Accepted' ? 'Accepting…' : 'Accept'}
              </button>
            </>
          )
        }
      >
        {selectedPlan && (
          <div className="cgp-review-content">
            {decisionError && (
              <div className="cgp-feedback cgp-feedback--error" role="alert">
                {decisionError}
              </div>
            )}

            <div className="cgp-review-summary">
              <Badge variant="submitted" className="cgp-submitted-badge">
                {selectedPlan.status || 'Submitted'}
              </Badge>
              <span>Submitted {formatDateTime(selectedPlan.submittedAt)}</span>
            </div>

            <div className="cgp-detail-grid">
              <section className="cgp-detail-card" aria-labelledby="cgp-student-heading">
                <h3 id="cgp-student-heading">Student</h3>
                <dl>
                  <div>
                    <dt>Name</dt>
                    <dd>{selectedPlan.student?.fullName || '—'}</dd>
                  </div>
                  <div>
                    <dt>Student ID</dt>
                    <dd>{selectedPlan.student?.studentId || '—'}</dd>
                  </div>
                  <div>
                    <dt>Email</dt>
                    <dd>{selectedPlan.student?.email || '—'}</dd>
                  </div>
                  <div>
                    <dt>Major</dt>
                    <dd>{selectedPlan.student?.major || '—'}</dd>
                  </div>
                </dl>
              </section>

              <section className="cgp-detail-card" aria-labelledby="cgp-advisor-heading">
                <h3 id="cgp-advisor-heading">Creating Advisor</h3>
                <dl>
                  <div>
                    <dt>Name</dt>
                    <dd>{selectedPlan.advisor?.fullName || '—'}</dd>
                  </div>
                  <div>
                    <dt>Email</dt>
                    <dd>{selectedPlan.advisor?.email || '—'}</dd>
                  </div>
                </dl>
              </section>
            </div>

            <p className="cgp-details-notice">
              Course-placement details are not included in the current submitted-plan response.
            </p>

            <div className="cgp-note-field">
              <label htmlFor="cgp-response-note">Coordinator response note (required)</label>
              <textarea
                id="cgp-response-note"
                className="form-control"
                rows={4}
                maxLength={RESPONSE_NOTE_MAX}
                value={responseNote}
                disabled={Boolean(submittingDecision)}
                aria-required="true"
                aria-invalid={Boolean(noteError)}
                aria-describedby={noteError ? 'cgp-note-error' : 'cgp-note-count'}
                placeholder="Explain the reason for accepting or rejecting this plan."
                onChange={(event) => {
                  setResponseNote(event.target.value);
                  if (noteError) setNoteError('');
                }}
              />
              {noteError && (
                <p id="cgp-note-error" className="cgp-field-error" role="alert">
                  {noteError}
                </p>
              )}
              <p id="cgp-note-count" className="cgp-note-count">
                {responseNote.length}/{RESPONSE_NOTE_MAX}
              </p>
            </div>
          </div>
        )}
      </Modal>
    </section>
  );
}
