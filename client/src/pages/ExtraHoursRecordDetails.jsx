import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { getExtraHoursRecordDetails } from '../services/extraHoursRecordService';
import '../components/students/studentDirectory.css';
import './ExtraHoursRecordDetails.css';
import PageHero from '../components/common/PageHero';
import LoadingState from '../components/common/LoadingState';

const dateFormatter = new Intl.DateTimeFormat('en-GB', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

function formatDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : dateFormatter.format(date);
}

function formatAmount(amount, currency) {
  if (currency) {
    return new Intl.NumberFormat('en-GB', {
      style: 'currency',
      currency,
      maximumFractionDigits: 2,
    }).format(amount ?? 0);
  }
  return new Intl.NumberFormat('en-GB', { maximumFractionDigits: 2 }).format(amount ?? 0);
}

function settlementLabel(value) {
  if (value === 'pay_now') return 'Pay now';
  if (value === 'next_installment') return 'Next installment';
  return '—';
}

function getStatusClass(status) {
  if (status === 'Paid') return 'is-paid';
  if (status === 'Rejected') return 'is-rejected';
  if (status === 'Deferred to Next Installment' || status === 'Deferred') return 'is-deferred';
  if (status === 'Pending' || status === 'Pending Approval' || status === 'Awaiting Payment Choice') return 'is-pending';
  return 'is-neutral';
}

function MoneyMovementsTable({ payments, deferredCharges }) {
  const movements = [
    ...(payments || []).map((payment) => ({
      id: payment._id,
      type: 'Payment',
      reference: payment.transactionReference || '—',
      amount: formatAmount(payment.amount, payment.currency),
      status: payment.status || '—',
      date: payment.paidAt,
    })),
    ...(deferredCharges || []).map((charge) => ({
      id: charge._id,
      type: 'Deferred charge',
      reference: charge.deferredChargeReference || '—',
      amount: formatAmount(charge.amountDue, charge.currency),
      status: charge.status || '—',
      date: charge.confirmedAt,
    })),
  ].sort((a, b) => {
    const timeA = a.date ? new Date(a.date).getTime() : 0;
    const timeB = b.date ? new Date(b.date).getTime() : 0;
    return timeB - timeA;
  });

  if (movements.length === 0) {
    return <p className="student-directory-message">No payments or deferred charges.</p>;
  }

  return (
    <div className="extra-hours-money-table-wrap">
      <table className="extra-hours-money-table">
        <thead>
          <tr>
            <th scope="col">Type</th>
            <th scope="col">Reference</th>
            <th scope="col">Amount</th>
            <th scope="col">Status</th>
            <th scope="col">Date</th>
          </tr>
        </thead>
        <tbody>
          {movements.map((movement) => (
            <tr key={movement.id}>
              <td>{movement.type}</td>
              <td>{movement.reference}</td>
              <td>{movement.amount}</td>
              <td>
                <span className={`extra-hours-record-status ${getStatusClass(movement.status)}`} title={movement.status}>
                  {movement.status}
                </span>
              </td>
              <td>{formatDate(movement.date)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function ExtraHoursRecordDetails() {
  const { requestId } = useParams();
  const [details, setDetails] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');

    getExtraHoursRecordDetails(requestId)
      .then((data) => {
        if (active) setDetails(data);
      })
      .catch((requestError) => {
        if (active) {
          setError(
            requestError.response?.data?.message ||
              requestError.message ||
              'Unable to load this extra-hours record.',
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [requestId]);

  const request = details?.request;

  const copyRequestId = async () => {
    if (!request?._id) return;
    try {
      await navigator.clipboard.writeText(request._id);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  };

  return (
    <section className="page students-page extra-hours-record-details-page">
      {error ? (
        <p className="student-directory-message" role="alert">{error}</p>
      ) : loading ? (
        <LoadingState as="p" className="student-directory-message" label="Loading record" />
      ) : request ? (
        <>
          <header className="extra-hours-record-details-topbar">
            <div className="extra-hours-record-details-title-row">
              <Link to="/finance/extra-hours-records" className="page-back-link">← Back</Link>
              <h1>Extra-Hours Record</h1>
            </div>
            <span
              className={`extra-hours-record-status ${getStatusClass(request.status)}`}
              title={request.status || '—'}
            >
              {request.status || '—'}
            </span>
          </header>

          <div className="extra-hours-record-details-grid">
            <section className="extra-hours-record-details-card" aria-labelledby="record-summary-heading">
              <header className="extra-hours-record-details-card-header">
                <h2 id="record-summary-heading">Request summary</h2>
                <button
                  type="button"
                  className="btn-secondary btn-sm"
                  disabled
                  title="No actions available yet."
                >
                  Actions
                </button>
              </header>

              <dl className="extra-hours-record-summary-grid">
                <div className="extra-hours-record-summary-item">
                  <dt>Student name</dt>
                  <dd>{details.student?.fullName || '—'}</dd>
                </div>
                <div className="extra-hours-record-summary-item">
                  <dt>Student ID</dt>
                  <dd>{details.student?.studentId || '—'}</dd>
                </div>
                <div className="extra-hours-record-summary-item">
                  <dt>Email</dt>
                  <dd>{details.student?.email || '—'}</dd>
                </div>
                <div className="extra-hours-record-summary-item">
                  <dt>Request ID</dt>
                  <dd className="extra-hours-record-request-id">
                    <span>{request._id}</span>
                    <button type="button" className="extra-hours-record-copy" onClick={copyRequestId}>
                      {copied ? 'Copied' : 'Copy'}
                    </button>
                  </dd>
                </div>
                <div className="extra-hours-record-summary-item">
                  <dt>Total hours</dt>
                  <dd>{request.totalHours ?? '—'}</dd>
                </div>
                <div className="extra-hours-record-summary-item">
                  <dt>Total cost</dt>
                  <dd>{formatAmount(request.totalCost, request.currency)}</dd>
                </div>
                <div className="extra-hours-record-summary-item">
                  <dt>Settlement option</dt>
                  <dd>{settlementLabel(request.settlementOption)}</dd>
                </div>
                <div className="extra-hours-record-summary-item">
                  <dt>Decision date</dt>
                  <dd>{formatDate(request.decidedAt)}</dd>
                </div>
              </dl>
            </section>

            <section className="extra-hours-record-details-card" aria-labelledby="record-money-heading">
              <header className="extra-hours-record-details-card-header">
                <h2 id="record-money-heading">Money movements</h2>
              </header>
              <MoneyMovementsTable payments={details.payments} deferredCharges={details.deferredCharges} />
            </section>
          </div>
        </>
      ) : null}
    </section>
  );
}
