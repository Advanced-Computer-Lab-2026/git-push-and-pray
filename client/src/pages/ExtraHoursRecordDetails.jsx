import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { getExtraHoursRecordDetails } from '../services/extraHoursRecordService';
import '../components/students/studentDirectory.css';
import './ExtraHoursRecordDetails.css';
import PageHero from '../components/common/PageHero';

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

function PaymentsTable({ payments }) {
  if (payments.length === 0) {
    return <p className="student-directory-message">No payments.</p>;
  }

  return (
    <div className="student-directory-table-wrap">
      <table className="student-directory-table">
        <thead>
          <tr>
            <th scope="col">Method</th>
            <th scope="col">Amount</th>
            <th scope="col">Status</th>
            <th scope="col">Transaction reference</th>
            <th scope="col">Paid date</th>
          </tr>
        </thead>
        <tbody>
          {payments.map((payment) => (
            <tr key={payment._id}>
              <td>{payment.method || '—'}</td>
              <td>{formatAmount(payment.amount, payment.currency)}</td>
              <td>{payment.status || '—'}</td>
              <td>{payment.transactionReference || '—'}</td>
              <td>{formatDate(payment.paidAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function DeferredChargesTable({ deferredCharges }) {
  if (deferredCharges.length === 0) {
    return <p className="student-directory-message">No deferred charges.</p>;
  }

  return (
    <div className="student-directory-table-wrap">
      <table className="student-directory-table">
        <thead>
          <tr>
            <th scope="col">Installment</th>
            <th scope="col">Amount due</th>
            <th scope="col">Status</th>
            <th scope="col">Deferred-charge reference</th>
            <th scope="col">Confirmed date</th>
          </tr>
        </thead>
        <tbody>
          {deferredCharges.map((charge) => (
            <tr key={charge._id}>
              <td>{charge.installmentLabel || '—'}</td>
              <td>{formatAmount(charge.amountDue, charge.currency)}</td>
              <td>{charge.status || '—'}</td>
              <td>{charge.deferredChargeReference || '—'}</td>
              <td>{formatDate(charge.confirmedAt)}</td>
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

  return (
    <section className="page students-page">
      <Link to="/finance/extra-hours-records" className="page-back-link">← Back to records</Link>
      <PageHero
        eyebrow="Finance"
        title="Extra-Hours Record Details"
        subtitle="The request, its payments and deferred charges, in one place."
      />

      {error ? (
        <p className="student-directory-message" role="alert">{error}</p>
      ) : loading ? (
        <p className="student-directory-message" role="status">Loading record…</p>
      ) : request ? (
        <section className="card extra-hours-record-details-card">
          <section className="extra-hours-record-details-section" aria-labelledby="record-student-heading">
            <h2 id="record-student-heading">Student details</h2>
            <dl className="student-details-list">
              <div className="student-details-item">
                <dt>Full name</dt>
                <dd className="extra-hours-record-details-student-name">
                  {details.student?.fullName || '—'}
                </dd>
              </div>
              <div className="student-details-item">
                <dt>Email</dt>
                <dd>{details.student?.email || '—'}</dd>
              </div>
              <div className="student-details-item">
                <dt>Student ID</dt>
                <dd>{details.student?.studentId || '—'}</dd>
              </div>
            </dl>
          </section>

          <section className="extra-hours-record-details-section" aria-labelledby="record-summary-heading">
            <h2 id="record-summary-heading">Request summary</h2>
            <dl className="student-details-list">
              <div className="student-details-item">
                <dt>Request ID</dt>
                <dd>{request._id}</dd>
              </div>
              <div className="student-details-item">
                <dt>Total hours</dt>
                <dd>{request.totalHours ?? '—'}</dd>
              </div>
              <div className="student-details-item">
                <dt>Total cost</dt>
                <dd>{formatAmount(request.totalCost, request.currency)}</dd>
              </div>
              <div className="student-details-item">
                <dt>Settlement option</dt>
                <dd>{settlementLabel(request.settlementOption)}</dd>
              </div>
              <div className="student-details-item">
                <dt>Status</dt>
                <dd>{request.status || '—'}</dd>
              </div>
              <div className="student-details-item">
                <dt>Decision date</dt>
                <dd>{formatDate(request.decidedAt)}</dd>
              </div>
            </dl>
          </section>

          <section className="extra-hours-record-details-section" aria-labelledby="record-payments-heading">
            <h2 id="record-payments-heading">Payments</h2>
            <PaymentsTable payments={details.payments} />
          </section>

          <section className="extra-hours-record-details-section" aria-labelledby="record-deferred-heading">
            <h2 id="record-deferred-heading">Deferred charges</h2>
            <DeferredChargesTable deferredCharges={details.deferredCharges} />
          </section>
        </section>
      ) : null}
    </section>
  );
}
