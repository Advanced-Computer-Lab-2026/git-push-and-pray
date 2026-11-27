import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { getExtraHoursRecords } from '../services/extraHoursRecordService';
import { downloadExtraHoursFinancialRecords } from '../services/extraHoursFinancialRecordsService';
import '../components/students/studentDirectory.css';
import './ExtraHoursRecords.css';
import PageHero from '../components/common/PageHero';
import LoadingState from '../components/common/LoadingState';
import ExtraHoursPagination from '../components/common/ExtraHoursPagination';

const PAGE_SIZE = 5;

const STATUSES = [
  'Awaiting Payment Choice',
  'Deferred to Next Installment',
  'Paid',
  'Pending Approval',
  'Rejected',
];

const dateFormatter = new Intl.DateTimeFormat('en-GB', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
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

function getStatusClass(status) {
  if (status === 'Paid') return 'is-paid';
  if (status === 'Rejected') return 'is-rejected';
  if (status === 'Deferred to Next Installment') return 'is-deferred';
  if (status === 'Pending Approval' || status === 'Awaiting Payment Choice') return 'is-pending';
  return 'is-neutral';
}

function getStatusLabel(status) {
  if (status === 'Awaiting Payment Choice') return 'Awaiting';
  if (status === 'Deferred to Next Installment') return 'Deferred';
  if (status === 'Pending Approval') return 'Pending';
  return status || '—';
}

export default function ExtraHoursRecords({ embedded = false }) {
  const navigate = useNavigate();
  const [records, setRecords] = useState([]);
  const [page, setPage] = useState(1);
  const [searchText, setSearchText] = useState('');
  const [submittedSearch, setSubmittedSearch] = useState('');
  const [filters, setFilters] = useState({
    from: '',
    to: '',
    settlementOption: '',
    status: '',
  });
  const [appliedFilters, setAppliedFilters] = useState({
    from: '',
    to: '',
    settlementOption: '',
    status: '',
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');
  const [exportNotice, setExportNotice] = useState('');
  const exportToastTimer = useRef(null);
  const exportNoticeTimer = useRef(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');

    getExtraHoursRecords({ q: submittedSearch, ...appliedFilters })
      .then((data) => {
        if (active) {
          const uniqueRecords = Array.from(
            new Map(data.map((record) => [String(record.request), record])).values(),
          );
          setRecords(uniqueRecords);
          setPage(1);
        }
      })
      .catch((requestError) => {
        if (active) {
          setError(
            requestError.response?.data?.message ||
              requestError.message ||
              'Unable to load extra-hours financial records.',
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [appliedFilters, submittedSearch]);

  const updateFilter = (key, value) => {
    setFilters((current) => ({ ...current, [key]: value }));
  };

  const applyFilters = () => {
    setAppliedFilters(filters);
  };

  const submitSearch = () => {
    const search = searchText.trim();
    setSubmittedSearch(search);
  };

  const clearSearch = () => {
    setSearchText('');
    setSubmittedSearch('');
  };

  const resetFilters = () => {
    const clearedFilters = { from: '', to: '', settlementOption: '', status: '' };
    setFilters(clearedFilters);
    setAppliedFilters(clearedFilters);
    setSearchText('');
    setSubmittedSearch('');
  };

  const exportRecords = async () => {
    setExporting(true);
    setExportError('');
    setExportNotice('');
    try {
      const filename = await downloadExtraHoursFinancialRecords({
        search: submittedSearch,
        ...appliedFilters,
      });
      setExportNotice(`Financial records exported as ${filename}.`);
      if (exportNoticeTimer.current) window.clearTimeout(exportNoticeTimer.current);
      exportNoticeTimer.current = window.setTimeout(() => setExportNotice(''), 3500);
    } catch (requestError) {
      setExportError(
        requestError.message || 'Could not export extra-hours financial records.',
      );
    } finally {
      setExporting(false);
    }
  };

  useEffect(() => {
    if (exportNotice) {
      clearTimeout(exportToastTimer.current);
      exportToastTimer.current = setTimeout(() => {
        setExportNotice('');
      }, 5000);
    }
  }, [exportNotice]);

  useEffect(() => () => {
    if (exportNoticeTimer.current) window.clearTimeout(exportNoticeTimer.current);
  }, []);

  const totalPages = Math.max(1, Math.ceil(records.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedRecords = records.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  return (
    <section className="page students-page extra-hours-records-page">
      {!embedded && <PageHero eyebrow="Finance" title="Extra-Hours Financial Records" />}

      <div className="filters-bar extra-hours-records-filter-card">
        <div className="extra-hours-records-search-row">
          <label className="student-directory-filter" htmlFor="extra-hours-record-search">
            <span>Search records</span>
            <input
              id="extra-hours-record-search"
              className="search-input"
              type="search"
              placeholder="Search by student ID, request ID, transaction or deferred-charge reference"
              value={searchText}
              onChange={(event) => setSearchText(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  submitSearch();
                }
              }}
            />
          </label>
          <div className="extra-hours-records-search-actions">
            <button type="button" className="btn-primary btn-sm" onClick={submitSearch}>
              Search
            </button>
            <button type="button" className="btn-secondary btn-sm" onClick={clearSearch}>
              Clear
            </button>
          </div>
        </div>
        <div className="extra-hours-records-filter-row">
          <label className="student-directory-filter">
            <span>From</span>
            <input
              className="filter-select"
              type="date"
              value={filters.from}
              onChange={(event) => updateFilter('from', event.target.value)}
            />
          </label>
          <label className="student-directory-filter">
            <span>To</span>
            <input
              className="filter-select"
              type="date"
              value={filters.to}
              onChange={(event) => updateFilter('to', event.target.value)}
            />
          </label>
          <label className="student-directory-filter">
            <span>Settlement option</span>
            <select
              className="filter-select"
              value={filters.settlementOption}
              onChange={(event) => updateFilter('settlementOption', event.target.value)}
            >
              <option value="">All</option>
              <option value="pay_now">Pay now</option>
              <option value="next_installment">Next installment</option>
            </select>
          </label>
          <label className="student-directory-filter">
            <span>Status</span>
            <select
              className="filter-select"
              value={filters.status}
              onChange={(event) => updateFilter('status', event.target.value)}
            >
              <option value="">All</option>
              {STATUSES.map((status) => (
                <option key={status} value={status}>{status}</option>
              ))}
            </select>
          </label>
          <button type="button" className="btn-primary btn-sm" onClick={applyFilters}>
            Apply
          </button>
          <button type="button" className="btn-secondary btn-sm" onClick={resetFilters}>
            Reset
          </button>
        </div>
      </div>

      <section className="extra-hours-records-results-card" aria-label="Extra-hours financial records">
        <div className="extra-hours-records-results-header">
          <div>
            <h2>Records</h2>
            <p>Review and open a request to see its payment history.</p>
          </div>
          <div className="extra-hours-records-results-actions">
            {!loading && !error && (
              <span className="extra-hours-records-count">
                {records.length} {records.length === 1 ? 'record' : 'records'}
              </span>
            )}
            <button
              type="button"
              className="btn-primary btn-sm"
              onClick={exportRecords}
              disabled={exporting}
            >
              {exporting ? 'Exporting…' : 'Export CSV'}
            </button>
          </div>
        </div>

        {exportError && (
          <p className="student-directory-message" role="alert">{exportError}</p>
        )}
        {exportNotice && (
          <div className="extra-hours-export-toast" role="status">{exportNotice}</div>
        )}

        {error ? (
          <p className="student-directory-message" role="alert">{error}</p>
        ) : loading ? (
          <LoadingState as="p" className="student-directory-message" label="Loading records" />
        ) : records.length === 0 ? (
          <p className="student-directory-message">
            {Object.values(appliedFilters).some(Boolean)
              ? 'No records match these filters.'
              : submittedSearch
                ? 'No records match your search.'
                : 'No extra-hours financial records yet.'}
          </p>
        ) : (
          <>
            <div className="student-directory-table-wrap extra-hours-records-table-wrap">
              <table className="student-directory-table">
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
                  {pagedRecords.map((record) => (
                    <tr
                      key={record.request}
                      className="extra-hours-record-row"
                      onClick={() =>
                        navigate(`/finance/extra-hours-records/${encodeURIComponent(record.request)}`)
                      }
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          navigate(`/finance/extra-hours-records/${encodeURIComponent(record.request)}`);
                        }
                      }}
                      role="link"
                      tabIndex={0}
                    >
                      <td>
                        <div className="extra-hours-record-student-name">{record.student?.fullName || '—'}</div>
                        <div className="extra-hours-record-student-id">{record.student?.studentId || '—'}</div>
                      </td>
                      <td>{record.request}</td>
                      <td>{formatAmount(record.amount, record.currency)}</td>
                      <td>
                        {record.settlementOption === 'pay_now'
                          ? 'Pay now'
                          : record.settlementOption === 'next_installment'
                            ? 'Next installment'
                            : '—'}
                      </td>
                      <td>{record.reference || '—'}</td>
                      <td>{formatDate(record.date)}</td>
                      <td>
                        <span
                          className={`extra-hours-record-status ${getStatusClass(record.status)}`}
                          title={record.status || '—'}
                        >
                          {getStatusLabel(record.status)}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ExtraHoursPagination page={safePage} totalPages={totalPages} onPageChange={setPage} />
            <div className="extra-hours-records-range">
              {records.length === 0
                ? '0 records'
                : `Showing ${(safePage - 1) * PAGE_SIZE + 1}–${Math.min(safePage * PAGE_SIZE, records.length)} of ${records.length}`}
            </div>
          </>
        )}
      </section>
    </section>
  );
}
