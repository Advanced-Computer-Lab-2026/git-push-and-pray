import { useEffect, useState } from 'react';
import {
  createSamplePendingExtraHoursRequest,
  getAdvisorExtraHoursRequests,
  withdrawExtraHoursRequest,
} from '../../services/extraHoursWithdrawService';
import LoadingState from '../common/LoadingState';
import ExtraHoursPagination from '../common/ExtraHoursPagination';
import './ExtraHoursWithdrawPanel.css';

const PAGE_SIZE = 5;

// Req 96: An Advisor withdraws an extra-hours request before Coordinator approval.
// An approved, rejected, paid or deferred request cannot be withdrawn.
// Approved requests use the cancellation or refund flow.

const money = (value, currency = 'EGP') =>
  new Intl.NumberFormat('en-GB', { style: 'currency', currency, maximumFractionDigits: 2 }).format(value ?? 0);

const STATUS_TONE = {
  'Pending Approval': 'warning',
  Withdrawn: 'muted',
  'Awaiting Payment Choice': 'warning',
  Paid: 'success',
  'Deferred to Next Installment': 'info',
  Rejected: 'danger',
  Refunded: 'muted',
};

const DECISION_LABEL = {
  pending: 'Pending',
  approved: 'Approved',
  rejected: 'Rejected',
};

export default function ExtraHoursWithdrawPanel({ onWithdrawn }) {
  const [requests, setRequests] = useState([]);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [creatingSample, setCreatingSample] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const loadRequests = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await getAdvisorExtraHoursRequests();
      setRequests(data || []);
    } catch (err) {
      setError(
        err?.response?.data?.message ||
          'Could not load advisor extra-hours requests.',
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRequests();
  }, []);

  const handleWithdraw = async (id) => {
    setBusyId(id);
    setError('');
    setSuccessMsg('');
    try {
      const updated = await withdrawExtraHoursRequest(id);
      setRequests((prev) => prev.map((item) => (item.id === id ? updated : item)));
      setSuccessMsg('Extra-hours request withdrawn before Coordinator approval.');
      if (onWithdrawn) onWithdrawn(updated);
    } catch (err) {
      setError(
        err?.response?.data?.message ||
          'Could not withdraw this extra-hours request.',
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateSamplePending = async () => {
    setCreatingSample(true);
    setError('');
    setSuccessMsg('');
    try {
      const created = await createSamplePendingExtraHoursRequest();
      setRequests((prev) => [created, ...prev]);
      setSuccessMsg('Created a pending extra-hours request ready to withdraw.');
      if (onWithdrawn) onWithdrawn(created);
    } catch (err) {
      setError(
        err?.response?.data?.message ||
          'Could not create a sample pending request.',
      );
    } finally {
      setCreatingSample(false);
    }
  };

  const totalPages = Math.max(1, Math.ceil(requests.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedRequests = requests.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  return (
    <section
      className="ehwp-panel"
      aria-labelledby="ehwp-heading"
      data-testid="ehwp-panel"
    >
      <header className="ehwp-header">
        <div>
          <p className="ehwp-eyebrow">Advisor Action</p>
          <h2 id="ehwp-heading">Withdraw Pending Extra-Hours Requests</h2>
          <p className="ehwp-subtitle">
            Withdraw an extra-hours request before Coordinator approval. An approved, rejected, paid or deferred
            request cannot be withdrawn — approved requests use the cancellation or refund flow.
          </p>
        </div>
      </header>

      {error && (
        <p className="ehwp-alert ehwp-alert--error" role="alert">
          {error}
        </p>
      )}

      {successMsg && (
        <p className="ehwp-alert ehwp-alert--success" role="status">
          {successMsg}
        </p>
      )}

      {loading ? (
        <LoadingState as="p" className="ehwp-empty" label="Loading extra-hours requests" />
      ) : requests.length === 0 ? (
        <p className="ehwp-empty">No extra-hours requests found.</p>
      ) : (
        <div className="ehwp-table-wrap">
          <table className="ehwp-table">
            <thead>
              <tr>
                <th scope="col">Student</th>
                <th scope="col">Requested Courses</th>
                <th scope="col">Coordinator Decision</th>
                <th scope="col">Current Status</th>
                <th scope="col">Withdrawal Action / Rule</th>
              </tr>
            </thead>
            <tbody>
              {pagedRequests.map((req) => {
                const statusTone = STATUS_TONE[req.status] || 'muted';
                const courseSummary = (req.courses || [])
                  .map((c) => `${c.code} (${c.creditHours} h)`)
                  .join(', ');

                return (
                  <tr key={req.id} data-testid={`ehwp-row-${req.id}`}>
                    <td>
                      <div className="ehwp-student">
                        <strong>{req.student?.fullName}</strong>
                        <span>{req.student?.studentId}</span>
                      </div>
                    </td>
                    <td>
                      <div className="ehwp-courses">
                        <span>{courseSummary}</span>
                        <span className="ehwp-meta">
                          {req.totalHours} h · {money(req.totalCost, req.currency)}
                        </span>
                      </div>
                    </td>
                    <td>
                      <span className="ehwp-decision">
                        {DECISION_LABEL[req.coordinatorDecision] || req.coordinatorDecision}
                      </span>
                    </td>
                    <td>
                      <span
                        className={`ehwp-badge ehwp-badge--${statusTone}`}
                        data-testid={`ehwp-status-${req.id}`}
                      >
                        {req.status}
                      </span>
                    </td>
                    <td>
                      {req.canWithdraw ? (
                        <button
                          type="button"
                          className="btn-primary btn-sm ehwp-withdraw-btn"
                          onClick={() => handleWithdraw(req.id)}
                          disabled={busyId === req.id}
                          data-testid={`ehwp-withdraw-btn-${req.id}`}
                        >
                          {busyId === req.id ? 'Withdrawing…' : 'Withdraw Request'}
                        </button>
                      ) : (
                        <div className="ehwp-locked">
                          <button
                            type="button"
                            className="btn-secondary btn-sm ehwp-withdraw-btn ehwp-withdraw-btn--disabled"
                            disabled
                            data-testid={`ehwp-withdraw-btn-${req.id}`}
                          >
                            Cannot Withdraw
                          </button>
                          <p
                            className="ehwp-locked-reason"
                            data-testid={`ehwp-reason-${req.id}`}
                          >
                            {req.cannotWithdrawReason}
                          </p>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <ExtraHoursPagination page={safePage} totalPages={totalPages} onPageChange={setPage} />
        </div>
      )}
    </section>
  );
}
