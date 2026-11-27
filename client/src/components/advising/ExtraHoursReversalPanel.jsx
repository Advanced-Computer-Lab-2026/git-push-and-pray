import { useEffect, useRef, useState } from 'react';
import {
  cancelUnpaidDeferredExtraHoursCharge,
  getReversibleFinancialRecords,
  refundPaidExtraHoursCharge,
} from '../../services/extraHoursReversalService';
import LoadingState from '../common/LoadingState';
import Modal from '../common/Modal';
import ExtraHoursPagination from '../common/ExtraHoursPagination';
import './ExtraHoursReversalPanel.css';

const PAGE_SIZE = 5;

// Req 102: Coordinator / Administrator refunds a paid extra-hours charge or cancels
// an unpaid deferred charge for an eligible cancelled request.
// - A paid amount is refunded to the student's wallet and cannot be refunded twice.
// - An unpaid deferred charge is removed from the next installment without crediting the wallet.
// - In both cases, revoke the related extra hours and unapplied schedule additions and retain the reversal history.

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

const STATUS_TONE = {
  Paid: 'success',
  'Deferred to Next Installment': 'info',
  Refunded: 'muted',
  Cancelled: 'warning',
  Failed: 'danger',
};

export default function ExtraHoursReversalPanel({ focusedRequestId, onReversed }) {
  const [records, setRecords] = useState([]);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [selected, setSelected] = useState(null);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const bannerRef = useRef(null);

  const scrollToBanner = () => {
    setTimeout(() => {
      if (bannerRef.current && typeof bannerRef.current.scrollIntoView === 'function') {
        bannerRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 50);
  };

  const loadRecords = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await getReversibleFinancialRecords();
      setRecords(data || []);
    } catch (err) {
      setError(
        err?.response?.data?.message ||
          'Could not load extra-hours financial records.',
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRecords();
  }, []);

  useEffect(() => { setPage(1); }, [focusedRequestId]);

  const handleRefundPaid = async (record) => {
    setBusyId(record.id);
    setError('');
    setSuccessMsg('');
    try {
      const res = await refundPaidExtraHoursCharge(
        record.id,
        'Refunded paid extra-hours charge for cancelled request.',
      );
      await loadRecords();
      setSuccessMsg(
        `Refunded ${money(res.walletCredit?.creditedAmount, record.currency)} to ${record.student?.fullName}'s wallet (new balance: ${money(res.walletCredit?.resultingBalance, record.currency)}) and revoked ${res.revocation?.revokedHours} credit hour(s) (${(res.revocation?.revokedCourses || []).join(', ')}).`,
      );
      scrollToBanner();
      if (onReversed) onReversed(res);
    } catch (err) {
      setError(
        err?.response?.data?.message ||
          'Could not refund this paid extra-hours charge.',
      );
      scrollToBanner();
    } finally {
      setBusyId(null);
      setSelected(null);
    }
  };

  const handleCancelDeferred = async (record) => {
    setBusyId(record.id);
    setError('');
    setSuccessMsg('');
    try {
      const res = await cancelUnpaidDeferredExtraHoursCharge(
        record.id,
        'Cancelled unpaid deferred charge from next installment.',
      );
      await loadRecords();
      setSuccessMsg(
        `Removed unpaid deferred charge (${record.reference}) from next installment without crediting the wallet and revoked ${res.revocation?.revokedHours} credit hour(s) (${(res.revocation?.revokedCourses || []).join(', ')}).`,
      );
      scrollToBanner();
      if (onReversed) onReversed(res);
    } catch (err) {
      setError(
        err?.response?.data?.message ||
          'Could not cancel this unpaid deferred charge.',
      );
      scrollToBanner();
    } finally {
      setBusyId(null);
      setSelected(null);
    }
  };

  const orderedRecords = focusedRequestId
    ? [...records].sort((a, b) => Number(b.requestId === focusedRequestId) - Number(a.requestId === focusedRequestId))
    : records;
  const totalPages = Math.max(1, Math.ceil(records.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedRecords = orderedRecords.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  return (
    <section
      className="ehrp-panel"
      aria-labelledby="ehrp-heading"
      data-testid="ehrp-panel"
    >
      <header className="ehrp-header">
        <div>
          <h2 id="ehrp-heading">Financial reversals</h2>
        </div>
      </header>

      <div ref={bannerRef}>
        {error && (
          <p className="ehrp-alert ehrp-alert--error" role="alert">
            {error}
          </p>
        )}

        {successMsg && (
          <p className="ehrp-alert ehrp-alert--success" role="status">
            {successMsg}
          </p>
        )}
      </div>

      {loading ? (
        <LoadingState as="p" className="ehrp-empty" label="Loading extra-hours financial records" />
      ) : records.length === 0 ? (
        <p className="ehrp-empty">No extra-hours financial records found.</p>
      ) : (
        <div className="ehrp-table-wrap">
          <table className="ehrp-table">
            <thead>
              <tr>
                <th scope="col">Student</th>
                <th scope="col">Courses &amp; Hours</th>
                <th scope="col">Reference &amp; Settlement</th>
                <th scope="col">Amount</th>
                <th scope="col">Status</th>
                <th scope="col">Reversal Action &amp; Audit History</th>
              </tr>
            </thead>
            <tbody>
              {pagedRecords.map((rec) => {
                const tone = STATUS_TONE[rec.status] || 'muted';
                const courseSummary = (rec.courses || [])
                  .map((c) => `${c.code} (${c.creditHours} h)`)
                  .join(', ');

                return (
                  <tr key={`${rec.recordType}-${rec.id}`} data-testid={`ehrp-row-${rec.id}`}
                    className={rec.requestId === focusedRequestId ? 'ehrp-focused' : undefined}>
                    <td>
                      <div className="ehrp-student">
                        <strong>{rec.student?.fullName}</strong>
                        <span>{rec.student?.studentId}</span>
                      </div>
                    </td>
                    <td>
                      <div className="ehrp-courses">
                        <span>{courseSummary || 'Extra credit hours'}</span>
                        <span className="ehrp-hours">{rec.totalHours} credit hour(s)</span>
                      </div>
                    </td>
                    <td>
                      <div className="ehrp-ref">
                        <code className="ehrp-code">{rec.reference}</code>
                        <span>{rec.settlementOptionLabel}</span>
                      </div>
                    </td>
                    <td className="ehrp-amount">{money(rec.amount, rec.currency)}</td>
                    <td>
                      <span
                        className={`ehrp-badge ehrp-badge--${tone}`}
                        data-testid={`ehrp-status-${rec.id}`}
                      >
                        {rec.status}
                      </span>
                    </td>
                    <td>
                      {rec.reversalRequest?.status === 'Pending' && (rec.canRefund || rec.canCancelDeferred) ? (
                        <p className="ehrp-pending">
                          <strong>Awaiting review</strong>
                          <span>{rec.reversalRequest.reason}</span>
                        </p>
                      ) : null}
                      {rec.canRefund ? (
                        <button
                          type="button"
                          className="btn-primary btn-sm ehrp-action-btn"
                          onClick={() => setSelected(rec)}
                          disabled={busyId === rec.id}
                          data-testid={`ehrp-refund-btn-${rec.id}`}
                        >
                          {busyId === rec.id ? 'Refunding…' : 'Refund Paid Charge to Wallet'}
                        </button>
                      ) : rec.canCancelDeferred ? (
                        <button
                          type="button"
                          className="btn-primary btn-sm ehrp-action-btn"
                          onClick={() => setSelected(rec)}
                          disabled={busyId === rec.id}
                          data-testid={`ehrp-cancel-btn-${rec.id}`}
                        >
                          {busyId === rec.id ? 'Cancelling…' : 'Cancel Unpaid Deferred Charge'}
                        </button>
                      ) : (
                        <div className="ehrp-disabled-wrap">
                          <button
                            type="button"
                            className="btn-secondary btn-sm ehrp-action-btn ehrp-action-btn--disabled"
                            disabled
                            data-testid={`ehrp-disabled-btn-${rec.id}`}
                          >
                            {rec.status === 'Refunded'
                              ? 'Already Refunded'
                              : rec.status === 'Cancelled' && rec.recordType === 'deferred_charge'
                              ? 'Deferred Charge Cancelled'
                              : 'Not Eligible'}
                          </button>
                          {rec.ineligibleReason && (
                            <p
                              className="ehrp-reason"
                              data-testid={`ehrp-reason-${rec.id}`}
                            >
                              {rec.ineligibleReason}
                            </p>
                          )}
                        </div>
                      )}

                      {(rec.reversalHistory || []).length > 0 && (
                        <ul
                          className="ehrp-history"
                          data-testid={`ehrp-history-${rec.id}`}
                        >
                          {rec.reversalHistory.map((item, idx) => (
                            <li key={idx}>
                              <strong>
                                {item.action === 'refund_paid_charge'
                                  ? 'Refunded to Wallet'
                                  : 'Removed from Next Installment (No Wallet Credit)'}
                              </strong>{' '}
                              · Revoked {item.revokedHours} h ({(item.revokedCourses || []).join(', ')}) ·{' '}
                              {formatDate(item.reversedAt)}
                            </li>
                          ))}
                        </ul>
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
      <Modal
        isOpen={Boolean(selected)}
        onClose={() => !busyId && setSelected(null)}
        title={selected?.canRefund ? 'Refund paid charge?' : 'Cancel deferred charge?'}
        footer={selected ? (
          <>
            <button type="button" className="btn-secondary" onClick={() => setSelected(null)} disabled={Boolean(busyId)}>Back</button>
            <button type="button" className="btn-danger" disabled={Boolean(busyId)}
              onClick={() => selected.canRefund ? handleRefundPaid(selected) : handleCancelDeferred(selected)}>
              {selected.canRefund ? 'Confirm refund' : 'Confirm cancellation'}
            </button>
          </>
        ) : null}
      >
        {selected ? (
          <p>
            {selected.canRefund ? 'Refund' : 'Remove'} {money(selected.amount, selected.currency)}
            {' '}{selected.canRefund ? 'to' : 'from'} {selected.student?.fullName}’s
            {' '}{selected.canRefund ? 'wallet.' : 'next installment.'} The related extra-hour allowance will be revoked.
          </p>
        ) : null}
      </Modal>
    </section>
  );
}
