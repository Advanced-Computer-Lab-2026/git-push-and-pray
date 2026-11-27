import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  decideExtraHoursRequest,
  getCoordinatorExtraHoursRequests,
  getExtraHoursRequestDetails,
} from '../services/extraHoursRequestService';
import './CoordinatorExtraHoursRequests.css';
import PageHero from '../components/common/PageHero';
import LoadingState from '../components/common/LoadingState';
import ModalLayer from '../components/common/ModalLayer';
import ExtraHoursPagination from '../components/common/ExtraHoursPagination';

const PAGE_SIZE = 5;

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
  if (!value) return '—';
  const date = new Date(value);
  return !Number.isNaN(date.getTime()) ? dateFormatter.format(date) : '—';
};

const DECISION_TONES = {
  Pending: 'warning',
  pending: 'warning',
  Approved: 'success',
  approved: 'success',
  Rejected: 'danger',
  rejected: 'danger',
};

const SETTLEMENT_STATUS_TONES = {
  NotApplicable: 'neutral',
  AwaitingPaymentChoice: 'warning',
  PendingPayment: 'info',
  Settled: 'success',
  Failed: 'danger',
  unsettled: 'warning',
  paid: 'success',
  deferred: 'info',
  refunded: 'neutral',
};

function DecisionBadge({ decision }) {
  const norm = decision ? decision.charAt(0).toUpperCase() + decision.slice(1).toLowerCase() : 'Pending';
  return (
    <span className={`cehr-badge cehr-badge--${DECISION_TONES[decision] || 'neutral'}`} data-testid="decision-badge">
      {norm}
    </span>
  );
}

function SettlementStatusBadge({ status }) {
  if (!status) return <span className="cehr-badge cehr-badge--neutral">—</span>;
  return (
    <span className={`cehr-badge cehr-badge--${SETTLEMENT_STATUS_TONES[status] || 'neutral'}`}>
      {status}
    </span>
  );
}

export default function CoordinatorExtraHoursRequests() {
  const [requests, setRequests] = useState([]);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  // Search & Filters state
  const [searchStudentId, setSearchStudentId] = useState('');
  const [filterAdvisor, setFilterAdvisor] = useState('All');
  const [filterDecision, setFilterDecision] = useState('All');
  const [filterSettlementOption, setFilterSettlementOption] = useState('All');
  const [filterSettlementStatus, setFilterSettlementStatus] = useState('All');

  // Inspection & Decision Modal state
  const [activeRequest, setActiveRequest] = useState(null);
  const [modalLoading, setModalLoading] = useState(false);
  const [responseNote, setResponseNote] = useState('');
  const [decisionPendingAction, setDecisionPendingAction] = useState(null); // 'Approve' | 'Reject' | null
  const [submittingDecision, setSubmittingDecision] = useState(false);
  const [actionError, setActionError] = useState('');

  const fetchRequests = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await getCoordinatorExtraHoursRequests({
        studentId: searchStudentId.trim() || undefined,
        advisor: filterAdvisor !== 'All' ? filterAdvisor : undefined,
        coordinatorDecision: filterDecision !== 'All' ? filterDecision : undefined,
        settlementOption: filterSettlementOption !== 'All' ? filterSettlementOption : undefined,
        settlementStatus: filterSettlementStatus !== 'All' ? filterSettlementStatus : undefined,
      });
      setRequests(data);
    } catch (err) {
      setError(err?.response?.data?.message || 'Failed to load extra-hours requests. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRequests();
  }, [filterDecision, filterSettlementOption, filterSettlementStatus, filterAdvisor]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    fetchRequests();
  };

  const handleResetFilters = () => {
    setSearchStudentId('');
    setFilterAdvisor('All');
    setFilterDecision('All');
    setFilterSettlementOption('All');
    setFilterSettlementStatus('All');
    // Reload full list
    getCoordinatorExtraHoursRequests({})
      .then(setRequests)
      .catch(() => {});
  };

  useEffect(() => {
    setPage(1);
  }, [requests.length, filterDecision, filterSettlementOption, filterSettlementStatus, filterAdvisor]);

  const totalPages = Math.max(1, Math.ceil(requests.length / PAGE_SIZE));
  const pagedRequests = useMemo(() => {
    const safePage = Math.min(page, totalPages);
    return requests.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  }, [requests, page, totalPages]);

  // Derive unique advisors for the filter dropdown
  const uniqueAdvisors = useMemo(() => {
    const map = new Map();
    for (const req of requests) {
      const adv = req.advisor || req.requestingAdvisor;
      if (adv && typeof adv === 'object' && adv.fullName) {
        map.set(adv.fullName, adv.fullName);
      } else if (typeof adv === 'string' && adv) {
        map.set(adv, adv);
      }
    }
    return Array.from(map.values());
  }, [requests]);

  // Inspect Request in Modal
  const openInspectModal = async (reqItem) => {
    setActiveRequest(reqItem);
    setResponseNote(reqItem.responseNote || reqItem.coordinatorNote || '');
    setDecisionPendingAction(null);
    setActionError('');
    setModalLoading(true);

    try {
      const fullDetails = await getExtraHoursRequestDetails(reqItem.id || reqItem._id);
      setActiveRequest(fullDetails);
      setResponseNote(fullDetails.responseNote || fullDetails.coordinatorNote || '');
    } catch (err) {
      // Fallback to item in list
      console.warn('Could not fetch latest details, showing cached version:', err);
    } finally {
      setModalLoading(false);
    }
  };

  const closeInspectModal = () => {
    setActiveRequest(null);
    setDecisionPendingAction(null);
    setActionError('');
    setResponseNote('');
  };

  // Handle Approve / Reject submission
  const handleExecuteDecision = async (decisionType) => {
    if (!activeRequest) return;
    const isApproval = decisionType.toLowerCase().startsWith('approve');
    const normalizedDecision = isApproval ? 'Approved' : 'Rejected';
    setSubmittingDecision(true);
    setActionError('');
    setSuccessMessage('');

    try {
      const updated = await decideExtraHoursRequest(activeRequest.id || activeRequest._id, {
        decision: normalizedDecision,
        responseNote: responseNote.trim(),
      });

      // Update active request
      setActiveRequest(updated);
      setDecisionPendingAction(null);

      // Update row in requests list
      setRequests((prev) =>
        prev.map((r) => ((r.id || r._id) === (updated.id || updated._id) ? updated : r)),
      );

      setSuccessMessage(
        `Extra-hours request for ${updated.studentId || 'student'} has been ${
          isApproval ? 'approved' : 'rejected'
        } successfully.`,
      );
    } catch (err) {
      setActionError(
        err?.response?.data?.message ||
          `Failed to ${normalizedDecision.toLowerCase()} request. Please verify eligibility or try again.`,
      );
    } finally {
      setSubmittingDecision(false);
    }
  };

  return (
    <div className="cehr-container" data-testid="coordinator-extra-hours-page">
      {/* Page Header */}
      <div className="cehr-breadcrumbs">
        <Link to="/dashboard" className="cehr-back-link page-nav-control">
          ← Back to Dashboard
        </Link>
        <span className="cehr-breadcrumb-separator">/</span>
        <span className="cehr-breadcrumb-current">Extra-Hours Management</span>
      </div>
      <PageHero
        title="Coordinator Extra-Hours Requests"
        actions={(
          <>
            <Link to="/extra-hours-history" className="cehr-secondary-btn">
              View Decision History →
            </Link>
            <button type="button" className="cehr-primary-btn" onClick={fetchRequests} disabled={loading}>
              {loading ? <LoadingState as="span" compact label="Refreshing requests" /> : '↻ Refresh Requests'}
            </button>
          </>
        )}
      />

      {/* Global Alerts */}
      {error && (
        <div className="cehr-alert cehr-alert--danger" role="alert">
          <span>{error}</span>
          <button type="button" className="cehr-alert-close" onClick={() => setError('')}>
            ✕
          </button>
        </div>
      )}

      {successMessage && (
        <div className="cehr-alert cehr-alert--success" role="status">
          <span>{successMessage}</span>
          <button type="button" className="cehr-alert-close" onClick={() => setSuccessMessage('')}>
            ✕
          </button>
        </div>
      )}

      {/* Search & Filter Toolbar */}
      <section className="cehr-controls-card" aria-label="Search and filter controls">
        <form onSubmit={handleSearchSubmit} className="cehr-search-form">
          <div className="cehr-search-group">
            <label htmlFor="student-id-search" className="cehr-label">
              Search by student ID
            </label>
            <div className="cehr-search-input-wrap">
              <input
                id="student-id-search"
                type="text"
                className="cehr-input filter-control"
                placeholder="e.g. 60-10001 or 58-..."
                value={searchStudentId}
                onChange={(e) => setSearchStudentId(e.target.value)}
                data-testid="student-id-search-input"
              />
              <button type="submit" className="cehr-search-btn" data-testid="search-submit-btn">
                Search
              </button>
              {searchStudentId && (
                <button
                  type="button"
                  className="cehr-clear-btn"
                  onClick={() => {
                    setSearchStudentId('');
                    getCoordinatorExtraHoursRequests({
                      advisor: filterAdvisor !== 'All' ? filterAdvisor : undefined,
                      coordinatorDecision: filterDecision !== 'All' ? filterDecision : undefined,
                      settlementOption: filterSettlementOption !== 'All' ? filterSettlementOption : undefined,
                      settlementStatus: filterSettlementStatus !== 'All' ? filterSettlementStatus : undefined,
                    }).then(setRequests);
                  }}
                  title="Clear search"
                >
                  ✕
                </button>
              )}
            </div>
          </div>
        </form>

        <div className="cehr-filters-grid" aria-label="Filters">
          {/* Filter 1: Requesting Advisor */}
          <div className="cehr-filter-item">
            <label htmlFor="filter-advisor" className="cehr-label">
              Requesting Advisor
            </label>
            <select
              id="filter-advisor"
              className="cehr-select filter-control"
              value={filterAdvisor}
              onChange={(e) => setFilterAdvisor(e.target.value)}
              data-testid="filter-advisor-select"
            >
              <option value="All">All Advisors</option>
              {uniqueAdvisors.map((advName) => (
                <option key={advName} value={advName}>
                  {advName}
                </option>
              ))}
            </select>
          </div>

          {/* Filter 2: Coordinator Decision */}
          <div className="cehr-filter-item">
            <label htmlFor="filter-decision" className="cehr-label">
              Coordinator Decision
            </label>
            <select
              id="filter-decision"
              className="cehr-select filter-control"
              value={filterDecision}
              onChange={(e) => setFilterDecision(e.target.value)}
              data-testid="filter-decision-select"
            >
              <option value="All">All Decisions</option>
              <option value="Pending">Pending</option>
              <option value="Approved">Approved</option>
              <option value="Rejected">Rejected</option>
            </select>
          </div>

          {/* Filter 3: Settlement Option */}
          <div className="cehr-filter-item">
            <label htmlFor="filter-settlement-option" className="cehr-label">
              Settlement Option
            </label>
            <select
              id="filter-settlement-option"
              className="cehr-select filter-control"
              value={filterSettlementOption}
              onChange={(e) => setFilterSettlementOption(e.target.value)}
              data-testid="filter-settlement-option-select"
            >
              <option value="All">All Options</option>
              <option value="None">None</option>
              <option value="PayNow">PayNow</option>
              <option value="Installment">Installment</option>
            </select>
          </div>

          {/* Filter 4: Settlement Status */}
          <div className="cehr-filter-item">
            <label htmlFor="filter-settlement-status" className="cehr-label">
              Settlement Status
            </label>
            <select
              id="filter-settlement-status"
              className="cehr-select filter-control"
              value={filterSettlementStatus}
              onChange={(e) => setFilterSettlementStatus(e.target.value)}
              data-testid="filter-settlement-status-select"
            >
              <option value="All">All Statuses</option>
              <option value="NotApplicable">NotApplicable</option>
              <option value="AwaitingPaymentChoice">AwaitingPaymentChoice</option>
              <option value="PendingPayment">PendingPayment</option>
              <option value="Settled">Settled</option>
              <option value="Failed">Failed</option>
            </select>
          </div>

          <div className="cehr-filter-reset-wrap">
            <button
              type="button"
              className="cehr-reset-btn"
              onClick={handleResetFilters}
              data-testid="reset-filters-btn"
            >
              Reset All Filters
            </button>
          </div>
        </div>
      </section>

      {/* Summary Table & Results Count */}
      <section className="cehr-table-section">
        <div className="cehr-table-header">
          <h2>
            Extra-Hours Requests
            <span className="cehr-count-badge">{requests.length}</span>
          </h2>
          <span className="cehr-table-hint">
            Click &quot;Inspect / Review&quot; on any request to view full details and decide approval or rejection.
          </span>
        </div>

        {loading ? (
          <div className="cehr-loading-box">
            <LoadingState as="p" label="Loading extra-hours requests" />
          </div>
        ) : requests.length === 0 ? (
          <div className="cehr-empty-box" data-testid="no-requests-msg">
            <h3>No requests match your current filters</h3>
            <p>Try resetting the search or adjusting the filter criteria above.</p>
            <button type="button" className="cehr-reset-btn" onClick={handleResetFilters}>
              Reset Filters
            </button>
          </div>
        ) : (
          <div className="cehr-table-wrapper">
            <table className="cehr-table" data-testid="coordinator-requests-table">
              <thead>
                <tr>
                  <th scope="col">Student ID &amp; Name</th>
                  <th scope="col">Requesting Advisor</th>
                  <th scope="col">Requested Courses</th>
                  <th scope="col" className="cehr-num">Hours</th>
                  <th scope="col" className="cehr-num">Total Cost</th>
                  <th scope="col">Decision</th>
                  <th scope="col">Settlement Status</th>
                  <th scope="col">Submitted</th>
                  <th scope="col" className="cehr-action-col">Action</th>
                </tr>
              </thead>
              <tbody>
                {pagedRequests.map((req) => {
                  const studentObj = typeof req.student === 'object' ? req.student : null;
                  const advisorObj = typeof req.advisor === 'object' ? req.advisor : req.requestingAdvisor;
                  const studentName = studentObj?.fullName || 'Student';
                  const studentId = req.studentId || studentObj?.studentId || '—';
                  const advisorName = advisorObj?.fullName || (typeof advisorObj === 'string' ? advisorObj : '—');
                  const courses = req.courses || req.requestedCourses || [];

                  return (
                    <tr key={req.id || req._id} data-testid={`request-row-${req.id || req._id}`}>
                      <td>
                        <strong className="cehr-student-id" data-testid="row-student-id">{studentId}</strong>
                        <span className="cehr-sub-text">{studentName}</span>
                      </td>
                      <td>
                        <span className="cehr-advisor-name" data-testid="row-advisor-name">{advisorName}</span>
                        {advisorObj?.email && (
                          <span className="cehr-sub-text">{advisorObj.email}</span>
                        )}
                      </td>
                      <td>
                        <div className="cehr-course-chips">
                          {courses.map((c) => (
                            <span
                              key={c.code || c.courseCode}
                              className={`cehr-chip${c.isRepeated ? ' cehr-chip--repeated' : ''}`}
                              title={`${c.name || c.courseTitle} (${c.creditHours} hrs)`}
                            >
                              {c.code || c.courseCode}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="cehr-num">
                        <strong>{req.totalHours || req.totalRequestedHours} hrs</strong>
                      </td>
                      <td className="cehr-num">
                        <strong className="cehr-cost-text">
                          {money(req.totalCost, req.currency)}
                        </strong>
                      </td>
                      <td>
                        <DecisionBadge decision={req.coordinatorDecision} />
                      </td>
                      <td>
                        <SettlementStatusBadge status={req.settlementStatus} />
                        <span className="cehr-sub-text">{req.settlementOption || 'None'}</span>
                      </td>
                      <td>
                        <span className="cehr-sub-text">{formatDate(req.submissionDate || req.createdAt)}</span>
                      </td>
                      <td className="cehr-action-col">
                        <button
                          type="button"
                          className="cehr-inspect-btn"
                          onClick={() => openInspectModal(req)}
                          data-testid={`inspect-btn-${req.id || req._id}`}
                        >
                          Inspect / Review
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <ExtraHoursPagination page={page} totalPages={totalPages} onPageChange={setPage} />
          </div>
        )}
      </section>

      {/* Req 84 & 87: Detailed Inspection & Decision Modal */}
      {activeRequest && (
        <ModalLayer
          onClose={closeInspectModal}
          dismissOnBackdrop={false}
          aria-labelledby="cehr-modal-title"
          data-testid="request-inspection-modal"
        >
          <div className="cehr-modal-content">
            <header className="cehr-modal-header">
              <div>
                <span className="cehr-modal-kicker">Request Inspection &amp; Decision</span>
                <h2 id="cehr-modal-title">
                  Extra-Hours Request · {activeRequest.studentId || 'Student'}
                </h2>
              </div>
              <div className="cehr-modal-header-actions">
                <DecisionBadge decision={activeRequest.coordinatorDecision} />
                <button
                  type="button"
                  className="cehr-modal-close"
                  onClick={closeInspectModal}
                  aria-label="Close modal"
                  data-testid="modal-close-btn"
                >
                  ✕
                </button>
              </div>
            </header>

            {modalLoading ? (
              <LoadingState compact className="cehr-modal-loading" label="Loading request details" />
            ) : (
              <div className="cehr-modal-body">
                {/* 1. Student Details (Req 84) */}
                <section className="cehr-modal-section">
                  <h3 className="cehr-section-title">1. Student Details</h3>
                  <div className="cehr-grid-meta">
                    <div>
                      <span className="cehr-meta-label">Full Name</span>
                      <strong data-testid="detail-student-name">
                        {(typeof activeRequest.student === 'object' && activeRequest.student?.fullName) ||
                          '—'}
                      </strong>
                    </div>
                    <div>
                      <span className="cehr-meta-label">Student ID</span>
                      <strong data-testid="detail-student-id">
                        {activeRequest.studentId ||
                          (typeof activeRequest.student === 'object' && activeRequest.student?.studentId) ||
                          '—'}
                      </strong>
                    </div>
                    <div>
                      <span className="cehr-meta-label">GUC Email</span>
                      <span data-testid="detail-student-email">
                        {(typeof activeRequest.student === 'object' && activeRequest.student?.email) ||
                          '—'}
                      </span>
                    </div>
                    <div>
                      <span className="cehr-meta-label">Semester</span>
                      <span data-testid="detail-student-semester">
                        {(typeof activeRequest.student === 'object' &&
                          (activeRequest.student?.semester ?? activeRequest.student?.currentSemester)) ||
                          activeRequest.eligibilitySnapshot?.currentSemester ||
                          '—'}
                      </span>
                    </div>
                    <div>
                      <span className="cehr-meta-label">GPA / Standing</span>
                      <span data-testid="detail-student-gpa">
                        {typeof activeRequest.student === 'object' && activeRequest.student?.gpa !== null
                          ? `${activeRequest.student.gpa} · ${activeRequest.student?.academicStanding || 'Good Standing'}`
                          : activeRequest.eligibilitySnapshot?.gpa !== null
                            ? `${activeRequest.eligibilitySnapshot.gpa} · ${activeRequest.eligibilitySnapshot.academicStanding}`
                            : '—'}
                      </span>
                    </div>
                  </div>
                </section>

                {/* 2. Requesting Advisor (Req 84) */}
                <section className="cehr-modal-section">
                  <h3 className="cehr-section-title">2. Requesting Advisor</h3>
                  <div className="cehr-grid-meta">
                    <div>
                      <span className="cehr-meta-label">Advisor Name</span>
                      <strong data-testid="detail-advisor-name">
                        {(typeof activeRequest.advisor === 'object' && activeRequest.advisor?.fullName) ||
                          (typeof activeRequest.requestingAdvisor === 'object' &&
                            activeRequest.requestingAdvisor?.fullName) ||
                          '—'}
                      </strong>
                    </div>
                    <div>
                      <span className="cehr-meta-label">GUC Email</span>
                      <span data-testid="detail-advisor-email">
                        {(typeof activeRequest.advisor === 'object' && activeRequest.advisor?.email) ||
                          (typeof activeRequest.requestingAdvisor === 'object' &&
                            activeRequest.requestingAdvisor?.email) ||
                          '—'}
                      </span>
                    </div>
                    {activeRequest.advisorNote && (
                      <div className="cehr-col-span-full">
                        <span className="cehr-meta-label">Advisor Note</span>
                        <p className="cehr-note-text">{activeRequest.advisorNote}</p>
                      </div>
                    )}
                  </div>
                </section>

                {/* 3 & 5. Requested Courses and Itemized Cost (Req 84) */}
                <section className="cehr-modal-section">
                  <h3 className="cehr-section-title">3 &amp; 5. Requested Courses &amp; Itemized Cost</h3>
                  <div className="cehr-table-wrapper">
                    <table className="cehr-table cehr-table--compact" data-testid="detail-courses-table">
                      <thead>
                        <tr>
                          <th scope="col">Course</th>
                          <th scope="col">Type</th>
                          <th scope="col" className="cehr-num">Hours</th>
                          <th scope="col" className="cehr-num">Price / Hour</th>
                          <th scope="col" className="cehr-num">Subtotal</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(activeRequest.courses || activeRequest.requestedCourses || []).map((c) => (
                          <tr key={c.code || c.courseCode}>
                            <td>
                              <strong>{c.code || c.courseCode}</strong>
                              <span className="cehr-sub-text">{c.name || c.courseTitle}</span>
                            </td>
                            <td>
                              <span className={`cehr-chip${c.isRepeated ? ' cehr-chip--repeated' : ''}`}>
                                {c.isRepeated ? 'Repeated (EGP 1,000/hr)' : 'New (EGP 800/hr)'}
                              </span>
                            </td>
                            <td className="cehr-num">{c.creditHours}</td>
                            <td className="cehr-num">{money(c.pricePerHour, activeRequest.currency)}</td>
                            <td className="cehr-num">
                              <strong>{money(c.subtotal, activeRequest.currency)}</strong>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr>
                          <th scope="row" colSpan={2}>Total</th>
                          <td className="cehr-num">
                            <strong>{activeRequest.totalHours || activeRequest.totalRequestedHours} hrs</strong>
                          </td>
                          <td />
                          <td className="cehr-num">
                            <strong className="cehr-total-cost" data-testid="detail-total-cost">
                              {money(activeRequest.totalCost, activeRequest.currency)}
                            </strong>
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </section>

                {/* 4. Eligibility Checks (Req 84) */}
                <section className="cehr-modal-section">
                  <h3 className="cehr-section-title">4. Eligibility Checks</h3>
                  <ul className="cehr-checks-list" data-testid="detail-eligibility-checks">
                    {(activeRequest.eligibilityChecks || []).map((check, i) => (
                      <li key={i} className={`cehr-check-item ${check.passed ? 'is-pass' : 'is-fail'}`}>
                        <span className="cehr-check-icon">{check.passed ? '✓' : '✗'}</span>
                        <div className="cehr-check-body">
                          <strong>{check.rule}</strong>
                          {check.detail && <span className="cehr-check-detail">{check.detail}</span>}
                        </div>
                      </li>
                    ))}
                  </ul>
                  <div className="cehr-eligibility-summary">
                    <span>
                      Standard Allowance: <strong>{activeRequest.standardAllowance} hrs</strong>
                    </span>
                    <span>
                      Graduating within 1 Year:{' '}
                      <strong>
                        {activeRequest.graduatingWithinYear || activeRequest.isGraduatingWithinOneYear ? 'Yes' : 'No'}
                      </strong>
                    </span>
                  </div>
                </section>

                {/* 6, 7 & 8. Decision, Settlement & Dates (Req 84) */}
                <section className="cehr-modal-section">
                  <h3 className="cehr-section-title">6, 7 &amp; 8. Decision, Settlement &amp; Submission</h3>
                  <div className="cehr-grid-meta">
                    <div>
                      <span className="cehr-meta-label">Coordinator Decision</span>
                      <DecisionBadge decision={activeRequest.coordinatorDecision} />
                    </div>
                    <div>
                      <span className="cehr-meta-label">Decided By</span>
                      <span>
                        {(typeof activeRequest.decidedBy === 'object' && activeRequest.decidedBy?.fullName) ||
                          '—'}
                      </span>
                    </div>
                    <div>
                      <span className="cehr-meta-label">Decided On</span>
                      <span>{formatDate(activeRequest.decidedAt)}</span>
                    </div>
                    <div>
                      <span className="cehr-meta-label">Submission Date</span>
                      <span data-testid="detail-submission-date">
                        {formatDate(activeRequest.submissionDate || activeRequest.createdAt)}
                      </span>
                    </div>
                    <div>
                      <span className="cehr-meta-label">Settlement Option</span>
                      <span data-testid="detail-settlement-option">{activeRequest.settlementOption || 'None'}</span>
                    </div>
                    <div>
                      <span className="cehr-meta-label">Settlement Status</span>
                      <span data-testid="detail-settlement-status">{activeRequest.settlementStatus || 'NotApplicable'}</span>
                    </div>
                    {(activeRequest.responseNote || activeRequest.coordinatorNote) && (
                      <div className="cehr-col-span-full">
                        <span className="cehr-meta-label">Coordinator Response Note</span>
                        <p className="cehr-note-text" data-testid="detail-response-note">
                          {activeRequest.responseNote || activeRequest.coordinatorNote}
                        </p>
                      </div>
                    )}
                  </div>
                </section>

                {/* Req 87: Coordinator Approve / Reject Action Form */}
                <section className="cehr-decision-action-box" aria-label="Coordinator Decision Action Form">
                  <h3 className="cehr-action-box-title">Submit decision</h3>

                  <div className="cehr-form-group">
                    <label htmlFor="coordinator-response-note" className="cehr-label">
                      Response Note (included in student &amp; advisor notifications)
                    </label>
                    <textarea
                      id="coordinator-response-note"
                      className="cehr-textarea"
                      rows={3}
                      placeholder="Add an optional explanation for approval or a specific reason if rejecting..."
                      value={responseNote}
                      onChange={(e) => setResponseNote(e.target.value)}
                      data-testid="response-note-input"
                    />
                  </div>

                  {actionError && (
                    <div className="cehr-alert cehr-alert--danger" role="alert" data-testid="action-error-alert">
                      {actionError}
                    </div>
                  )}

                  {decisionPendingAction ? (
                    <div className="cehr-confirmation-box" data-testid="decision-confirm-dialog">
                      <p>
                        Are you sure you want to <strong>{decisionPendingAction}</strong> this request for{' '}
                        <strong>{activeRequest.studentId}</strong>?
                      </p>
                      {decisionPendingAction === 'Approve' && (
                        <p className="cehr-critical-rule-hint">
                          <strong>CRITICAL RULE:</strong> Approval transitions status to{' '}
                          <em>&quot;Awaiting Payment Choice&quot;</em>. Approval alone <strong>DOES NOT</strong> activate
                          the extra hours on the student&apos;s schedule allowance until settled by the student.
                        </p>
                      )}
                      <div className="cehr-confirm-btn-group">
                        <button
                          type="button"
                          className={
                            decisionPendingAction === 'Approve'
                              ? 'cehr-approve-btn'
                              : 'cehr-reject-btn'
                          }
                          onClick={() => handleExecuteDecision(decisionPendingAction)}
                          disabled={submittingDecision}
                          data-testid="confirm-execute-decision-btn"
                        >
                          {submittingDecision
                            ? 'Submitting…'
                            : `Yes, Confirm ${decisionPendingAction}`}
                        </button>
                        <button
                          type="button"
                          className="cehr-cancel-btn"
                          onClick={() => setDecisionPendingAction(null)}
                          disabled={submittingDecision}
                          data-testid="cancel-decision-btn"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="cehr-action-buttons-group">
                      <button
                        type="button"
                        className="cehr-approve-btn"
                        onClick={() => setDecisionPendingAction('Approve')}
                        data-testid="approve-request-btn"
                      >
                        ✓ Approve Request
                      </button>
                      <button
                        type="button"
                        className="cehr-reject-btn"
                        onClick={() => setDecisionPendingAction('Reject')}
                        data-testid="reject-request-btn"
                      >
                        ✕ Reject Request
                      </button>
                    </div>
                  )}
                </section>
              </div>
            )}

            <footer className="cehr-modal-footer">
              <button
                type="button"
                className="cehr-secondary-btn"
                onClick={closeInspectModal}
                data-testid="back-to-requests-btn"
              >
                ← Back to Requests
              </button>
            </footer>
          </div>
        </ModalLayer>
      )}
    </div>
  );
}
