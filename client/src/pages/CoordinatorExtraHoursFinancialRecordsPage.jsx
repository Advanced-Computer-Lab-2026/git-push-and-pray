import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  downloadExtraHoursFinancialRecords,
  getExtraHoursFinancialRecords,
} from '../services/extraHoursFinancialRecordsService';
import './CoordinatorExtraHoursFinancialRecordsPage.css';
import PageHero from '../components/common/PageHero';
import LoadingState from '../components/common/LoadingState';
import ExtraHoursPagination from '../components/common/ExtraHoursPagination';

const PAGE_SIZE = 5;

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
  try {
    return new Intl.NumberFormat('en-GB', {
      style: 'currency',
      currency: currency || 'EGP',
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${amount} ${currency || 'EGP'}`;
  }
}

export default function CoordinatorExtraHoursFinancialRecordsPage({ embedded = false, filters = {} }) {
  const [records, setRecords] = useState([]);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError('');

    getExtraHoursFinancialRecords()
      .then((data) => {
        if (!Array.isArray(data)) {
          throw new Error('The server returned an invalid financial-record list.');
        }
        if (active) setRecords(data);
      })
      .catch((loadFailure) => {
        if (active) {
          setLoadError(
            loadFailure?.response?.data?.message ||
              loadFailure?.message ||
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
  }, [refreshVersion]);

  const exportRecords = async () => {
    setExporting(true);
    setExportError('');
    setNotice('');
    try {
      const filename = await downloadExtraHoursFinancialRecords(filters);
      setNotice(`Financial records exported as ${filename}.`);
    } catch (exportError) {
      setExportError(exportError.message || 'Could not export extra-hours financial records.');
    } finally {
      setExporting(false);
    }
  };

  const exportButton = (
    <button
      type="button"
      className="btn-primary btn-sm"
      onClick={exportRecords}
      disabled={exporting}
    >
      {exporting ? 'Exporting…' : 'Export CSV'}
    </button>
  );

  return (
    <section className="ehr-export-page">
      {!embedded && <div className="ehr-export-topbar">
        <Link to="/dashboard" className="records-back-link">
          ← Back to Dashboard
        </Link>
      </div>}

      {embedded ? <div className="hub-export-action">{exportButton}</div> : (
        <PageHero title="Extra-Hours Financial Records" actions={exportButton} />
      )}

      {loadError && (
        <div className="ehr-export-feedback ehr-export-feedback--error" role="alert">
          <span>{loadError}</span>
          <button
            type="button"
            className="btn-secondary btn-sm"
            onClick={() => setRefreshVersion((current) => current + 1)}
          >
            Retry
          </button>
        </div>
      )}
      {exportError && <p className="ehr-export-feedback ehr-export-feedback--error" role="alert">{exportError}</p>}
      {notice && <p className="ehr-export-feedback ehr-export-feedback--success" role="status">{notice}</p>}

      <div className="ehr-export-summary" aria-live="polite">
        {loading ? <LoadingState as="span" compact label="Loading financial records" /> : `${records.length} ${records.length === 1 ? 'record' : 'records'} found`}
      </div>

      {!loading && !loadError && records.length === 0 && (
        <div className="ehr-export-empty">
          <h2>No financial records found</h2>
          <p>Payment and deferred-charge records will appear here when they are created.</p>
        </div>
      )}

      {!loading && !loadError && records.length > 0 && (() => {
        const totalPages = Math.max(1, Math.ceil(records.length / PAGE_SIZE));
        const safePage = Math.min(page, totalPages);
        const pagedRecords = records.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
        return (
          <div className="ehr-export-table-wrap">
            <table className="ehr-export-table">
              <caption className="ehr-export-visually-hidden">Extra-hours financial records</caption>
              <thead>
                <tr>
                  <th scope="col">Date and time</th>
                  <th scope="col">Student</th>
                  <th scope="col">Request ID</th>
                  <th scope="col">Amount</th>
                  <th scope="col">Settlement option</th>
                  <th scope="col">Payment channel</th>
                  <th scope="col">Reference</th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {pagedRecords.map((record) => (
                  <tr key={record.id}>
                    <td>{formatDate(record.date)}</td>
                    <td>
                      <span className="ehr-export-cell-primary">{record.studentId || '—'}</span>
                      {record.studentName && <span className="ehr-export-cell-sub">{record.studentName}</span>}
                    </td>
                    <td>{record.requestId || '—'}</td>
                    <td>{formatAmount(record.amount, record.currency)}</td>
                    <td>{record.settlementOption || '—'}</td>
                    <td>{record.paymentChannel || '—'}</td>
                    <td>{record.reference || '—'}</td>
                    <td>{record.status || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <ExtraHoursPagination page={safePage} totalPages={totalPages} onPageChange={setPage} />
          </div>
        );
      })()}
    </section>
  );
}
