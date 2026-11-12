import { useEffect, useState } from 'react';
import { getExtraHoursRecords } from '../services/extraHoursRecordService';

const dateFormatter = new Intl.DateTimeFormat('en-GB', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

const amountFormatter = new Intl.NumberFormat('en-GB', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

function formatDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : dateFormatter.format(date);
}

function formatSettlementOption(value) {
  if (value === 'pay_now') return 'Pay now';
  if (value === 'next_installment') return 'Next installment';
  return '—';
}

export default function ExtraHoursRecords() {
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;

    getExtraHoursRecords()
      .then((data) => {
        if (active) setRecords(data);
      })
      .catch((requestError) => {
        if (active) {
          setError(
            requestError.response?.data?.message ||
              requestError.message ||
              'Could not load extra-hours financial records.',
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  return (
    <section>
      <header className="page-header-container">
        <div className="page-title-group">
          <p className="eyebrow">Finance</p>
          <h1>Extra-Hours Financial Records</h1>
        </div>
      </header>

      {error && <p role="alert">{error}</p>}
      {loading ? (
        <p role="status">Loading extra-hours financial records…</p>
      ) : records.length === 0 ? (
        <p>No extra-hours financial records yet.</p>
      ) : (
        <div style={{ overflowX: 'auto' }}>
          <table>
            <thead>
              <tr>
                <th scope="col">Student</th>
                <th scope="col">Request</th>
                <th scope="col">Amount</th>
                <th scope="col">Settlement</th>
                <th scope="col">Reference</th>
                <th scope="col">Date</th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {records.map((record) => (
                <tr key={record.request}>
                  <td>
                    <div>{record.student?.fullName || '—'}</div>
                    <div>{record.student?.studentId || '—'}</div>
                  </td>
                  <td>{record.request}</td>
                  <td>{amountFormatter.format(record.amount)}</td>
                  <td>{formatSettlementOption(record.settlementOption)}</td>
                  <td>{record.reference || '—'}</td>
                  <td>{formatDate(record.date)}</td>
                  <td>{record.status || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
