import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Badge from '../components/common/Badge';
import Modal from '../components/common/Modal';
import {
  approveRemovalRequest,
  getRemovalRequestDetails,
  listAllRemovalRequests,
  rejectRemovalRequest,
} from '../services/mandatoryRemovalService';
import './CoordinatorRemovalRequests.css';

// Reqs 65-69: Coordinator views, searches, filters, inspects, and approves/rejects
// mandatory-course removal requests.

const RESPONSE_NOTE_MAX = 1000;

const STATUS_BADGE = {
  Pending: 'upcoming',
  Approved: 'active',
  Rejected: 'elective',
};

const CATEGORY_LABELS = {
  makeup_eligibility: 'Makeup eligibility',
  deferral: 'Deferral',
};

const MAKEUP_LABELS = {
  'first-makeup': 'First makeup',
  'second-makeup': 'Second makeup',
};

const dateFormatter = new Intl.DateTimeFormat('en-GB', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
});

const dateTimeFormatter = new Intl.DateTimeFormat('en-GB', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

const formatDate = (value) => {
  if (!value) return '—';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '—' : dateFormatter.format(d);
};

const formatDateTime = (value) => {
  if (!value) return '—';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '—' : dateTimeFormatter.format(d);
};

const apiErrorMessage = (error, fallback) =>
  error?.response?.data?.message || error?.message || fallback;

export default function CoordinatorRemovalRequests() {
  const [requests, setRequests] = useState([]);
  const [advisors, setAdvisors] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Search & filter state (Reqs 66-67)
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [advisorId, setAdvisorId] = useState('all');
  const [status, setStatus] = useState('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  // Details & review modal state (Reqs 68-69)
  const [selectedRequest, setSelectedRequest] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');
  const [responseNote, setResponseNote] = useState('');
  const [noteError, setNoteError] = useState('');
  const [submittingDecision, setSubmittingDecision] = useState(''); // '' | 'Approved' | 'Rejected'

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const fetchRequests = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await listAllRemovalRequests({
        search: debouncedSearch,
        advisorId,
        status,
        startDate,
        endDate,
      });
      const data = res?.data || {};
      setRequests(data.requests || []);
      if (data.filterOptions?.advisors) {
        setAdvisors(data.filterOptions.advisors);
      }
    } catch (err) {
      setError(apiErrorMessage(err, 'Failed to load mandatory-course removal requests.'));
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, advisorId, status, startDate, endDate]);

  useEffect(() => {
    fetchRequests();
  }, [fetchRequests]);

  const activeFilterCount =
    (debouncedSearch ? 1 : 0) +
    (advisorId !== 'all' ? 1 : 0) +
    (status !== 'all' ? 1 : 0) +
    (startDate ? 1 : 0) +
    (endDate ? 1 : 0);

  const clearFilters = () => {
    setSearchInput('');
    setDebouncedSearch('');
    setAdvisorId('all');
    setStatus('all');
    setStartDate('');
    setEndDate('');
  };

  const openDetails = async (request) => {
    setSelectedRequest(request);
    setResponseNote(request.responseNote || '');
    setNoteError('');
    setDetailError('');
    setDetailLoading(true);
    try {
      const res = await getRemovalRequestDetails(request.id);
      if (res?.data?.request) {
        setSelectedRequest(res.data.request);
        setResponseNote(res.data.request.responseNote || '');
      }
    } catch (err) {
      setDetailError(apiErrorMessage(err, 'Could not refresh request details.'));
    } finally {
      setDetailLoading(false);
    }
  };

  const closeDetails = () => {
    if (submittingDecision) return;
    setSelectedRequest(null);
    setResponseNote('');
    setNoteError('');
    setDetailError('');
  };

  const handleDecision = async (decision) => {
    if (!selectedRequest) return;
    const trimmed = responseNote.trim();
    if (!trimmed) {
      setNoteError('A response note is required.');
      return;
    }
    setNoteError('');
    setDetailError('');
    setNotice('');
    setSubmittingDecision(decision);
    try {
      const res =
        decision === 'Approved'
          ? await approveRemovalRequest(selectedRequest.id, trimmed)
          : await rejectRemovalRequest(selectedRequest.id, trimmed);
      const updated = res?.data?.request;
      const draftsUpdated = res?.data?.draftSchedulesUpdated || 0;

      if (updated) {
        setSelectedRequest(updated);
        setRequests((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      }
      const courseCode = updated?.course?.code || selectedRequest.course?.code || 'course';
      if (decision === 'Approved') {
        setNotice(
          `Approved removal of ${courseCode}. It was removed from the student's mandatory candidates${
            draftsUpdated > 0 ? ` and ${draftsUpdated} unprocessed draft schedule(s)` : ''
          }.`,
        );
      } else {
        setNotice(`Rejected removal request for ${courseCode}. The course remains mandatory.`);
      }
      await fetchRequests();
    } catch (err) {
      setDetailError(apiErrorMessage(err, `Failed to ${decision === 'Approved' ? 'approve' : 'reject'} request.`));
    } finally {
      setSubmittingDecision('');
    }
  };

  return (
    <section className="page crr-page">
      <div className="crr-topbar">
        <Link to="/dashboard" className="records-back-link">
          ← Back to Dashboard
        </Link>
        <button type="button" className="btn-secondary btn-sm" onClick={fetchRequests} disabled={loading}>
          Refresh
        </button>
      </div>

      <header className="page-header-container">
        <div className="page-title-group">
          <p className="eyebrow">Coordinator · Requirements 65–69</p>
          <h1>Mandatory-Course Removal Requests</h1>
          <p className="page-subtitle">
            Review advisor requests to remove mandatory courses, inspect full eligibility details, and approve or reject with a response note.
          </p>
        </div>
      </header>

      {/* Reqs 66 & 67: Search and Filter Bar */}
      <div className="crr-filters" role="search" aria-label="Search and filter removal requests">
        <div className="crr-field">
          <label htmlFor="crr-search">Search</label>
          <div className="crr-search-wrap">
            <input
              id="crr-search"
              type="text"
              className="form-control"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Student ID, course code, or advisor name/email"
            />
            {searchInput && (
              <button
                type="button"
                className="crr-clear-search"
                aria-label="Clear search"
                onClick={() => {
                  setSearchInput('');
                  setDebouncedSearch('');
                }}
              >
                ×
              </button>
            )}
          </div>
        </div>

        <div className="crr-field">
          <label htmlFor="crr-filter-advisor">Requesting Advisor</label>
          <select
            id="crr-filter-advisor"
            className="form-control"
            value={advisorId}
            onChange={(e) => setAdvisorId(e.target.value)}
          >
            <option value="all">All advisors</option>
            {advisors.map((adv) => (
              <option key={adv.id} value={adv.id}>
                {adv.fullName} ({adv.email})
              </option>
            ))}
          </select>
        </div>

        <div className="crr-field">
          <label htmlFor="crr-filter-status">Status</label>
          <select
            id="crr-filter-status"
            className="form-control"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option value="all">All statuses</option>
            <option value="Pending">Pending</option>
            <option value="Approved">Approved</option>
            <option value="Rejected">Rejected</option>
          </select>
        </div>

        <div className="crr-field">
          <label htmlFor="crr-filter-start">Submitted From</label>
          <input
            id="crr-filter-start"
            type="date"
            className="form-control"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
          />
        </div>

        <div className="crr-field">
          <label htmlFor="crr-filter-end">Submitted To</label>
          <input
            id="crr-filter-end"
            type="date"
            className="form-control"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
          />
        </div>

        <div className="crr-filter-actions">
          <button
            type="button"
            className="btn-secondary btn-sm"
            disabled={activeFilterCount === 0}
            onClick={clearFilters}
          >
            Clear ({activeFilterCount})
          </button>
        </div>
      </div>

      {notice && (
        <div className="crr-feedback crr-feedback--success" role="status">
          <span>{notice}</span>
          <button type="button" className="btn-sm" onClick={() => setNotice('')}>
            Dismiss
          </button>
        </div>
      )}

      {error && (
        <div className="crr-feedback crr-feedback--error" role="alert">
          <span>{error}</span>
          <button type="button" className="btn-secondary btn-sm" onClick={fetchRequests}>
            Retry
          </button>
        </div>
      )}

      <div className="crr-summary" aria-live="polite">
        <span>
          {loading
            ? 'Loading removal requests…'
            : `${requests.length} ${requests.length === 1 ? 'request' : 'requests'} found`}
        </span>
      </div>

      {!loading && !error && requests.length === 0 ? (
        <div className="crr-empty">
          <h2>No mandatory-course removal requests found</h2>
          <p>
            {activeFilterCount > 0
              ? 'No requests match your current search or filter criteria.'
              : 'When advisors submit mandatory-course removal requests, they will appear here.'}
          </p>
          {activeFilterCount > 0 && (
            <button type="button" className="btn-secondary btn-sm" onClick={clearFilters}>
              Clear filters
            </button>
          )}
        </div>
      ) : (
        !loading &&
        requests.length > 0 && (
          <div className="crr-table-wrap">
            <table className="crr-table">
              <thead>
                <tr>
                  <th scope="col">Student</th>
                  <th scope="col">Course</th>
                  <th scope="col">Requesting Advisor</th>
                  <th scope="col">Category</th>
                  <th scope="col">Submitted</th>
                  <th scope="col">Status</th>
                  <th scope="col">Action</th>
                </tr>
              </thead>
              <tbody>
                {requests.map((req) => (
                  <tr key={req.id}>
                    <td>
                      <div className="crr-cell-primary">{req.student?.studentId || '—'}</div>
                      <div className="crr-cell-sub">{req.student?.fullName || 'Unknown student'}</div>
                    </td>
                    <td>
                      <div className="crr-cell-primary">{req.course?.code || '—'}</div>
                      <div className="crr-cell-sub">{req.course?.name || ''}</div>
                    </td>
                    <td>
                      <div className="crr-cell-primary">{req.advisor?.fullName || '—'}</div>
                      <div className="crr-cell-sub">{req.advisor?.email || ''}</div>
                    </td>
                    <td>
                      <div>{CATEGORY_LABELS[req.category] || req.category}</div>
                      {req.makeupType && (
                        <div className="crr-cell-sub">{MAKEUP_LABELS[req.makeupType] || req.makeupType}</div>
                      )}
                    </td>
                    <td>{formatDate(req.submissionDate)}</td>
                    <td>
                      <Badge variant={STATUS_BADGE[req.status] || 'core'}>{req.status}</Badge>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="btn-secondary btn-sm"
                        onClick={() => openDetails(req)}
                      >
                        {req.status === 'Pending' ? 'Review' : 'View details'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      )}

      {/* Reqs 68 & 69: Full Details & Review Modal */}
      <Modal
        isOpen={Boolean(selectedRequest)}
        onClose={closeDetails}
        title={
          selectedRequest
            ? `Removal Request · ${selectedRequest.course?.code || ''} (${selectedRequest.student?.studentId || ''})`
            : 'Removal Request Details'
        }
        footer={
          selectedRequest && (
            <>
              <button
                type="button"
                className="btn-secondary"
                onClick={closeDetails}
                disabled={Boolean(submittingDecision)}
              >
                Close
              </button>
              {selectedRequest.status === 'Pending' && (
                <>
                  <button
                    type="button"
                    className="btn-danger"
                    disabled={Boolean(submittingDecision) || detailLoading}
                    onClick={() => handleDecision('Rejected')}
                  >
                    {submittingDecision === 'Rejected' ? 'Rejecting…' : 'Reject'}
                  </button>
                  <button
                    type="button"
                    className="btn-primary"
                    disabled={Boolean(submittingDecision) || detailLoading}
                    onClick={() => handleDecision('Approved')}
                  >
                    {submittingDecision === 'Approved' ? 'Approving…' : 'Approve'}
                  </button>
                </>
              )}
            </>
          )
        }
      >
        {selectedRequest && (
          <div>
            {detailLoading && <p role="status">Refreshing request details…</p>}
            {detailError && (
              <p role="alert" className="crr-feedback crr-feedback--error" style={{ marginBottom: '1rem' }}>
                {detailError}
              </p>
            )}

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
              <span>
                Submitted on <strong>{formatDateTime(selectedRequest.submissionDate)}</strong>
              </span>
              <Badge variant={STATUS_BADGE[selectedRequest.status] || 'core'}>{selectedRequest.status}</Badge>
            </div>

            <div className="crr-detail-grid">
              <div className="crr-detail-card">
                <h3>Student Info</h3>
                <dl className="crr-detail-dl">
                  <div>
                    <dt>Name</dt>
                    <dd>{selectedRequest.student?.fullName || '—'}</dd>
                  </div>
                  <div>
                    <dt>Student ID</dt>
                    <dd>{selectedRequest.student?.studentId || '—'}</dd>
                  </div>
                  <div>
                    <dt>Email</dt>
                    <dd>{selectedRequest.student?.email || '—'}</dd>
                  </div>
                  <div>
                    <dt>Major / Semester</dt>
                    <dd>
                      {selectedRequest.student?.major || '—'} · Sem {selectedRequest.student?.currentSemester ?? '—'}
                    </dd>
                  </div>
                  <div>
                    <dt>Standing / GPA</dt>
                    <dd>
                      {selectedRequest.student?.academicStanding || '—'}
                      {selectedRequest.student?.gpa !== null && selectedRequest.student?.gpa !== undefined
                        ? ` (${selectedRequest.student.gpa})`
                        : ''}
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="crr-detail-card">
                <h3>Course &amp; Advisor Info</h3>
                <dl className="crr-detail-dl">
                  <div>
                    <dt>Course</dt>
                    <dd>
                      {selectedRequest.course?.code} — {selectedRequest.course?.name}
                    </dd>
                  </div>
                  <div>
                    <dt>Credit Hours</dt>
                    <dd>{selectedRequest.course?.creditHours ?? '—'}</dd>
                  </div>
                  <div>
                    <dt>Category</dt>
                    <dd>
                      {CATEGORY_LABELS[selectedRequest.category] || selectedRequest.category}
                      {selectedRequest.makeupType
                        ? ` (${MAKEUP_LABELS[selectedRequest.makeupType] || selectedRequest.makeupType})`
                        : ''}
                    </dd>
                  </div>
                  <div>
                    <dt>Advisor</dt>
                    <dd>{selectedRequest.advisor?.fullName || '—'}</dd>
                  </div>
                  <div>
                    <dt>Advisor Email</dt>
                    <dd>{selectedRequest.advisor?.email || '—'}</dd>
                  </div>
                </dl>
              </div>
            </div>

            <div className="crr-reason-box">
              <h3>Removal Reason</h3>
              <p>{selectedRequest.reason}</p>
            </div>

            {selectedRequest.status === 'Pending' ? (
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label htmlFor="crr-response-note">Coordinator Response Note (required)</label>
                <textarea
                  id="crr-response-note"
                  className="form-control"
                  rows={3}
                  maxLength={RESPONSE_NOTE_MAX}
                  value={responseNote}
                  disabled={Boolean(submittingDecision)}
                  aria-required="true"
                  aria-invalid={Boolean(noteError)}
                  aria-describedby={noteError ? 'crr-note-error' : undefined}
                  placeholder="Enter your approval or rejection rationale..."
                  onChange={(e) => {
                    setResponseNote(e.target.value);
                    if (noteError) setNoteError('');
                  }}
                />
                {noteError && (
                  <p id="crr-note-error" role="alert" className="crr-field-error">
                    {noteError}
                  </p>
                )}
              </div>
            ) : (
              <div className="crr-reason-box" style={{ marginBottom: 0 }}>
                <h3>Coordinator Decision</h3>
                <p>
                  <strong>Status:</strong> {selectedRequest.status}
                  {selectedRequest.reviewedBy?.fullName ? ` by ${selectedRequest.reviewedBy.fullName}` : ''}
                  {selectedRequest.reviewedAt ? ` on ${formatDateTime(selectedRequest.reviewedAt)}` : ''}
                </p>
                <p style={{ marginTop: '0.45rem' }}>
                  <strong>Response Note:</strong> {selectedRequest.responseNote || '—'}
                </p>
              </div>
            )}
          </div>
        )}
      </Modal>
    </section>
  );
}

