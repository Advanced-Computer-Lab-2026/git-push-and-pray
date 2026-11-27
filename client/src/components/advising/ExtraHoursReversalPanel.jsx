import { useEffect, useRef, useState } from 'react';
import {
  cancelUnpaidDeferredExtraHoursCharge,
  createSampleReversibleCharges,
  getReversibleFinancialRecords,
  refundPaidExtraHoursCharge,
} from '../../services/extraHoursReversalService';
import LoadingState from '../common/LoadingState';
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

export default function ExtraHoursReversalPanel({ onReversed }) {
  const [records, setRecords] = useState([]);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [creatingSample, setCreatingSample] = useState(false);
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
    }
  };

  const handleCreateSample = async () => {
    setCreatingSample(true);
    setError('');
    setSuccessMsg('');
    try {
      const updated = await createSampleReversibleCharges();
      setRecords(updated || []);
      setSuccessMsg(
        'Created a sample Paid charge and a sample Unpaid Deferred charge ready for reversal testing.',
      );
      if (onReversed) onReversed();
    } catch (err) {
      setError(
        err?.response?.data?.message ||
          'Could not create sample financial records.',
      );
    } finally {
      setCreatingSample(false);
    }
  };

  const totalPages = Math.max(1, Math.ceil(records.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedRecords = records.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  return (
    <section
      className="ehrp-panel"
      aria-labelledby="ehrp-heading"
      data-testid="ehrp-panel"
    >
      <header className="ehrp-header">
        <div>
          <p className="ehrp-eyebrow">Financial Reversals</p>
          <h2 id="ehrp-heading">Refund Paid Charges &amp; Cancel Unpaid Deferred Charges</h2>
          <p className="ehrp-subtitle">
            Paid charges are refunded to the student&apos;s wallet and cannot be refunded twice. Unpaid deferred charges
            are removed from the next installment without crediting the wallet. Both revoke the related extra hours and
            unapplied schedule additions while retaining reversal history.
          </p>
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
                  <tr key={`${rec.recordType}-${rec.id}`} data-testid={`ehrp-row-${rec.id}`}>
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
                      {rec.canRefund ? (
                        <button
                          type="button"
                          className="btn-primary btn-sm ehrp-action-btn"
                          onClick={() => handleRefundPaid(rec)}
                          disabled={busyId === rec.id}
                          data-testid={`ehrp-refund-btn-${rec.id}`}
                        >
                          {busyId === rec.id ? 'Refunding…' : 'Refund Paid Charge to Wallet'}
                        </button>
                      ) : rec.canCancelDeferred ? (
                        <button
                          type="button"
                          className="btn-primary btn-sm ehrp-action-btn"
                          onClick={() => handleCancelDeferred(rec)}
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
    </section>
  );
}
