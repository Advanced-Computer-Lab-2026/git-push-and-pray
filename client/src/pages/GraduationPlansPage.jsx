import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Badge from '../components/common/Badge';
import Modal from '../components/common/Modal';
import DeleteConfirmation from '../components/common/DeleteConfirmation';
import { useAuth } from '../context/AuthContext';
import { ROLES } from '../constants/roles';
import { getGraduationPlan, deleteGraduationPlan, listGraduationPlans } from '../services/graduationService';
import './GraduationPlansPage.css';
import PageHero from '../components/common/PageHero';
import LoadingState from '../components/common/LoadingState';

// Requirements 110/111: Advisors see their own plans (private drafts included);
// Coordinators see all submitted plans and can filter by status, Advisor and
// submission date. Private drafts never appear for the Coordinator.
const STATUS_BADGE = {
  Draft: 'upcoming',
  Submitted: 'core',
  Accepted: 'active',
  Rejected: 'elective',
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

const termLabel = (term) => `${term.season} ${term.academicYear}`;

export default function GraduationPlansPage() {
  const { user } = useAuth();
  const isCoordinator = String(user?.role || '').toLowerCase() === ROLES.COORDINATOR;

  const [plans, setPlans] = useState([]);
  const [advisors, setAdvisors] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Coordinator filters (Req 111).
  const [status, setStatus] = useState('all');
  const [advisorId, setAdvisorId] = useState('all');
  const [submittedFrom, setSubmittedFrom] = useState('');
  const [submittedTo, setSubmittedTo] = useState('');

  const [detail, setDetail] = useState(null);
  const [draftToDelete, setDraftToDelete] = useState(null);

  const fetchPlans = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await listGraduationPlans({ status, advisorId, submittedFrom, submittedTo });
      const data = res?.data || {};
      setPlans(data.plans || []);
      if (data.filterOptions?.advisors) setAdvisors(data.filterOptions.advisors);
    } catch (err) {
      setError(apiErrorMessage(err, 'Failed to load graduation plans.'));
    } finally {
      setLoading(false);
    }
  }, [status, advisorId, submittedFrom, submittedTo, isCoordinator]);

  useEffect(() => {
    fetchPlans();
  }, [fetchPlans]);

  const clearFilters = () => {
    setStatus('all');
    setAdvisorId('all');
    setSubmittedFrom('');
    setSubmittedTo('');
  };
  const activeFilterCount =
    (status !== 'all' ? 1 : 0) + (advisorId !== 'all' ? 1 : 0) + (submittedFrom ? 1 : 0) + (submittedTo ? 1 : 0);

  const openDetail = async (plan) => {
    setDetail({ plan, loading: true, error: '' });
    try {
      const res = await getGraduationPlan(plan.id);
      if (res?.data?.plan) setDetail({ plan: res.data.plan, loading: false, error: '' });
    } catch (err) {
      setDetail((prev) => ({ ...prev, loading: false, error: apiErrorMessage(err, 'Could not load plan details.') }));
    }
  };

  const handleDeleteDraft = async () => {
    setNotice('');
    await deleteGraduationPlan(draftToDelete.id);
    setPlans((prev) => prev.filter((item) => item.id !== draftToDelete.id));
    setNotice('Draft graduation plan deleted.');
  };

  return (
    <section className="page gp-page">
      <PageHero
        eyebrow="Graduation"
        title={isCoordinator ? 'Submitted Graduation Plans' : 'My Graduation Plans'}
        subtitle={isCoordinator
          ? 'All submitted plans awaiting or holding a decision. Private Advisor drafts are never listed here.'
          : 'Drafts stay private to you until submitted; submitted plans are read-only and awaiting the Coordinator.'}
        actions={!isCoordinator ? (
          <Link className="btn-primary" to="/graduation/new">
            + New graduation plan
          </Link>
        ) : null}
      />

      {isCoordinator && (
        <div className="gp-filters">
          <div className="gp-field">
            <label htmlFor="gp-status">Status</label>
            <select id="gp-status" className="filter-control" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="all">All statuses</option>
              <option value="Submitted">Submitted</option>
              <option value="Accepted">Accepted</option>
              <option value="Rejected">Rejected</option>
            </select>
          </div>
          <div className="gp-field">
            <label htmlFor="gp-advisor">Advisor</label>
            <select id="gp-advisor" className="filter-control" value={advisorId} onChange={(e) => setAdvisorId(e.target.value)}>
              <option value="all">All advisors</option>
              {advisors.map((advisor) => (
                <option key={advisor.id} value={advisor.id}>
                  {advisor.fullName}
                </option>
              ))}
            </select>
          </div>
          <div className="gp-field">
            <label htmlFor="gp-from">Submitted from</label>
            <input id="gp-from" type="date" className="filter-control" value={submittedFrom} onChange={(e) => setSubmittedFrom(e.target.value)} />
          </div>
          <div className="gp-field">
            <label htmlFor="gp-to">Submitted to</label>
            <input id="gp-to" type="date" className="filter-control" value={submittedTo} onChange={(e) => setSubmittedTo(e.target.value)} />
          </div>
          <div className="gp-filter-actions">
            <button type="button" className="btn-secondary" onClick={clearFilters} disabled={activeFilterCount === 0}>
              Clear{activeFilterCount ? ` (${activeFilterCount})` : ''}
            </button>
          </div>
        </div>
      )}

      {notice && <div className="gp-feedback gp-feedback-ok">{notice}</div>}
      {error && <div className="gp-feedback gp-feedback-error">{error}</div>}

      {loading ? (
        <LoadingState className="gp-loading" label="Loading graduation plans" />
      ) : plans.length === 0 ? (
        <div className="gp-empty">
          No graduation plans match this view.
          {!isCoordinator && (
            <>
              {' '}
              <Link to="/graduation/new">Create the first one</Link>.
            </>
          )}
        </div>
      ) : (
        <div className="gp-table-wrap">
          <table className="gp-table">
            <thead>
              <tr>
                <th>Student</th>
                <th>Major</th>
                {!isCoordinator && <th>Advisor</th>}
                <th>Terms</th>
                <th>Assigned courses</th>
                <th>Status</th>
                <th>Submitted</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {plans.map((plan) => (
                <tr key={plan.id}>
                  <td>
                    <strong>{plan.student?.fullName || plan.student?.studentId || '—'}</strong>
                    <span className="gp-cell-sub">{plan.student?.studentId}</span>
                  </td>
                  <td>{plan.student?.major || '—'}</td>
                  {!isCoordinator && <td>{plan.advisor?.fullName || '—'}</td>}
                  <td>
                    <span className="gp-cell-sub">{plan.terms.map(termLabel).join(' → ') || 'No terms chosen'}</span>
                  </td>
                  <td>{plan.assignments.length}</td>
                  <td>
                    <Badge variant={STATUS_BADGE[plan.status] || 'core'}>{plan.status}</Badge>
                  </td>
                  <td>{formatDateTime(plan.submittedAt)}</td>
                  <td className="gp-actions-cell">
                    <div className="gp-actions-row">
                      {isCoordinator || plan.status !== 'Draft' ? (
                        <button type="button" className="btn-sm btn-secondary" onClick={() => openDetail(plan)}>
                          View
                        </button>
                      ) : (
                        <Link
                          className="btn-sm btn-secondary"
                          to={`/graduation/${plan.id}${plan.student?.studentId ? `?student=${encodeURIComponent(plan.student.studentId)}` : ''}`}
                        >
                          Open
                        </Link>
                      )}
                      {!isCoordinator && plan.status === 'Draft' && (
                        <button type="button" className="btn-sm btn-danger" onClick={() => setDraftToDelete(plan)}>
                          Delete
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {draftToDelete && (
        <DeleteConfirmation title="Delete graduation draft" confirmLabel="Delete draft"
          onCancel={() => setDraftToDelete(null)} onConfirm={handleDeleteDraft}>
          Delete the private draft for <strong>{draftToDelete.student?.fullName || draftToDelete.student?.studentId || 'this student'}</strong>?
        </DeleteConfirmation>
      )}

      <Modal isOpen={Boolean(detail)} onClose={() => setDetail(null)} title="Graduation plan details">
        {detail && (
          <div className="gp-detail">
            {detail.error && <div className="gp-feedback gp-feedback-error">{detail.error}</div>}
            <dl className="gp-detail-meta">
              <div>
                <dt>Student</dt>
                <dd>
                  {detail.plan.student?.fullName} ({detail.plan.student?.studentId})
                </dd>
              </div>
              <div>
                <dt>Advisor</dt>
                <dd>{detail.plan.advisor?.fullName}</dd>
              </div>
              <div>
                <dt>Status</dt>
                <dd>
                  <Badge variant={STATUS_BADGE[detail.plan.status] || 'core'}>{detail.plan.status}</Badge>
                </dd>
              </div>
              <div>
                <dt>Submitted</dt>
                <dd>{formatDate(detail.plan.submittedAt)}</dd>
              </div>
            </dl>
            {detail.plan.exitExamOverride ? (
              <div className="gp-override-note">
                Exit exam covers <strong>{detail.plan.exitExamOverride.courseCode}</strong> (approved by the Coordinator).
              </div>
            ) : null}
            {detail.plan.termSummaries?.length ? (
              <div className="gp-terms-grid">
                {detail.plan.termSummaries.map((term) => (
                  <div key={term.termKey} className={`gp-term-card${term.creditHours > term.limit ? ' gp-term-over' : ''}`}>
                    <h3>{termLabel(term)}</h3>
                    <p className="gp-term-hours">
                      {term.creditHours} / {term.limit} credit hours
                    </p>
                    <ul>
                      {(detail.plan.assignments || [])
                        .filter((item) => item.termKey === term.termKey)
                        .map((item) => (
                          <li key={item.courseId}>
                            {item.courseCode} <span className="gp-cell-sub">({item.creditHours}h)</span>
                          </li>
                        ))}
                    </ul>
                  </div>
                ))}
              </div>
            ) : detail.loading ? (
              <LoadingState as="p" compact className="muted" label="Loading term details" />
            ) : null}
            {detail.plan.responseNote ? (
              <p className="gp-response-note">
                <strong>Coordinator note:</strong> {detail.plan.responseNote}
              </p>
            ) : null}
          </div>
        )}
      </Modal>
    </section>
  );
}
