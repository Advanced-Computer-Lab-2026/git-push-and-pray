import { useEffect, useMemo, useState } from 'react';
import { getExtraHoursRecords } from '../services/extraHoursRecordService';
import '../components/students/studentDirectory.css';

const STATUSES = [
  'Pending Approval',
  'Withdrawn',
  'Rejected',
  'Awaiting Payment Choice',
  'Paid',
  'Deferred to Next Installment',
  'Refunded',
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

function matchesDateRange(value, from, to) {
  if (!from && !to) return true;
  if (!value) return false;

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return false;

  if (from) {
    const start = new Date(`${from}T00:00:00`);
    if (date < start) return false;
  }
  if (to) {
    const end = new Date(`${to}T00:00:00`);
    end.setDate(end.getDate() + 1);
    if (date >= end) return false;
  }
  return true;
}

export default function ExtraHoursRecords() {
  const [records, setRecords] = useState([]);
  const [searchText, setSearchText] = useState('');
  const [submittedSearch, setSubmittedSearch] = useState('');
  const [filters, setFilters] = useState({
    settlementOption: '',
    status: '',
    from: '',
    to: '',
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');

    getExtraHoursRecords(submittedSearch)
      .then((data) => {
        if (active) setRecords(data);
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
  }, [submittedSearch]);

  const filteredRecords = useMemo(
    () =>
      records.filter(
        (record) =>
          (!filters.settlementOption ||
            record.settlementOption === filters.settlementOption) &&
          (!filters.status || record.status === filters.status) &&
          matchesDateRange(record.date, filters.from, filters.to),
      ),
    [filters, records],
  );

  const updateFilter = (key, value) => {
    setFilters((current) => ({ ...current, [key]: value }));
  };

  const submitSearch = () => {
    setSubmittedSearch(searchText.trim());
  };

  const clearSearch = () => {
    setSearchText('');
    setSubmittedSearch('');
  };

  const resetFilters = () => {
    setFilters({ settlementOption: '', status: '', from: '', to: '' });
  };

  return (
    <section className="page students-page">
      <header className="page-header-container">
        <div className="page-title-group">
          <h1>Extra-Hours Financial Records</h1>
          <p className="page-subtitle">
            Extra-hours requests, payments and deferred charges.
          </p>
        </div>
      </header>

      <div className="filters-bar">
        <label className="student-search-label" htmlFor="extra-hours-record-search">
          Search records
        </label>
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
        <button type="button" className="btn-primary btn-sm" onClick={submitSearch}>
          Search
        </button>
        <button type="button" className="btn-secondary btn-sm" onClick={clearSearch}>
          Clear
        </button>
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
        <button type="button" className="btn-secondary btn-sm" onClick={resetFilters}>
          Reset
        </button>
      </div>

      {error ? (
        <p className="student-directory-message" role="alert">{error}</p>
      ) : loading ? (
        <p className="student-directory-message" role="status">Loading records…</p>
      ) : filteredRecords.length === 0 ? (
        <p className="student-directory-message">
          {submittedSearch
            ? 'No records match your search.'
            : 'No extra-hours financial records yet.'}
        </p>
      ) : (
        <div className="student-directory-table-wrap">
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
              {filteredRecords.map((record) => (
                <tr key={record.request}>
                  <td>
                    <div>{record.student?.fullName || '—'}</div>
                    <div>{record.student?.studentId || '—'}</div>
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
