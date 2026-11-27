import { useEffect, useState } from 'react';
import { getMyExtraHoursFinancialHistory } from '../../services/extraHoursFinancialHistoryService';
import LoadingState from '../common/LoadingState';
import ExtraHoursPagination from '../common/ExtraHoursPagination';
import './ExtraHoursFinancialHistorySection.css';

const PAGE_SIZE = 5;

// Req 97: View my extra-hours payment and deferred-charge history including each record's settlement option and status.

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
  Failed: 'danger',
  Cancelled: 'warning',
  Refunded: 'muted',
};

export default function ExtraHoursFinancialHistorySection({ refreshTrigger = 0 }) {
  const [records, setRecords] = useState([]);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');

    getMyExtraHoursFinancialHistory()
      .then((data) => {
        if (active) setRecords(data || []);
      })
      .catch(() => {
        if (active) {
          setError('Could not load your payment and deferred-charge history.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [refreshTrigger]);

  const totalPages = Math.max(1, Math.ceil(records.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedRecords = records.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  return (
    <section
      className="ehfh-section"
      aria-labelledby="ehfh-heading"
      data-testid="ehfh-section"
    >
      <header className="ehfh-header">
        <div>
          <p className="ehfh-eyebrow">Financial Records</p>
          <h2 id="ehfh-heading">Payment & Deferred-Charge History</h2>
          <p className="ehfh-subtitle">
            All extra-hours payments and deferred installment charges recorded for your account, including each
            record&apos;s settlement option and current status.
          </p>
        </div>
      </header>

      {error && (
        <p className="ehfh-alert" role="alert">
          {error}
        </p>
      )}

      {loading ? (
        <LoadingState as="p" className="ehfh-empty" label="Loading payment and deferred-charge history" />
      ) : records.length === 0 ? (
        <div className="ehfh-empty">
          <p>No extra-hours payments or deferred charges have been recorded yet.</p>
        </div>
      ) : (
        <div className="ehfh-table-wrap">
          <table className="ehfh-table" data-testid="ehfh-table">
            <thead>
              <tr>
                <th scope="col">Reference</th>
                <th scope="col">Record Type</th>
                <th scope="col">Courses</th>
                <th scope="col">Settlement Option</th>
                <th scope="col">Channel / Installment</th>
                <th scope="col" className="ehfh-num">Amount</th>
                <th scope="col">Status</th>
                <th scope="col">Date</th>
              </tr>
            </thead>
            <tbody>
              {pagedRecords.map((rec) => {
                const tone = STATUS_TONE[rec.status] || 'muted';
                const coursesText =
                  rec.courses && rec.courses.length > 0
                    ? rec.courses.map((c) => c.code).join(', ')
                    : '—';
                return (
                  <tr key={`${rec.recordType}-${rec.id}`}>
                    <td>
                      <span className="ehfh-ref">{rec.reference}</span>
                    </td>
                    <td>
                      <span className="ehfh-type">
                        {rec.recordType === 'payment' ? 'Payment' : 'Deferred Charge'}
                      </span>
                    </td>
                    <td>
                      <span className="ehfh-courses">{coursesText}</span>
                      {rec.termLabel && <span className="ehfh-term">{rec.termLabel}</span>}
                    </td>
                    <td>
                      <span className="ehfh-option" data-testid={`ehfh-option-${rec.reference}`}>
                        {rec.settlementOptionLabel}
                      </span>
                    </td>
                    <td>{rec.channelLabel}</td>
                    <td className="ehfh-num ehfh-amount">{money(rec.amount, rec.currency)}</td>
                    <td>
                      <span
                        className={`ehfh-badge ehfh-badge--${tone}`}
                        data-testid={`ehfh-status-${rec.reference}`}
                      >
                        {rec.status}
                      </span>
                    </td>
                    <td className="ehfh-date">{formatDate(rec.date)}</td>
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
