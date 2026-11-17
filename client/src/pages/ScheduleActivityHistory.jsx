import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { listScheduleActivityHistory } from '../services/scheduleActivityHistoryService';
import './ScheduleActivityHistory.css';

const EMPTY_FILTERS = { actionType: '', startDate: '', endDate: '', search: '' };
const ACTION_LABELS = {
  processed: 'Schedule processed',
  reopened: 'Schedule reopened',
};

const dateTimeFormatter = new Intl.DateTimeFormat('en-GB', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

function formatDateTime(value) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : dateTimeFormatter.format(date);
}

function formatRole(value) {
  return value ? value.replace(/-/g, ' ') : 'Staff';
}

function getErrorMessage(error) {
  return error?.response?.data?.message || error?.message || 'Failed to load schedule activity history.';
}

export default function ScheduleActivityHistory() {
  const [draftFilters, setDraftFilters] = useState(EMPTY_FILTERS);
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [activities, setActivities] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filterError, setFilterError] = useState('');
  const [refreshVersion, setRefreshVersion] = useState(0);

  useEffect(() => {
    let active = true;

    async function fetchHistory() {
      setLoading(true);
      setError('');
      try {
        const result = await listScheduleActivityHistory(filters);
        const data = result?.data;
        if (!Array.isArray(data?.activities)) {
          throw new Error('The server returned an invalid activity-history list.');
        }
        if (active) {
          setActivities(data.activities);
          setTotal(Number(data.total) || 0);
        }
      } catch (fetchError) {
        if (active) setError(getErrorMessage(fetchError));
      } finally {
        if (active) setLoading(false);
      }
    }

    fetchHistory();
    return () => {
      active = false;
    };
  }, [filters, refreshVersion]);

  const updateDraftFilter = (field, value) => {
    setDraftFilters((current) => ({ ...current, [field]: value }));
    setFilterError('');
  };

  const submitFilters = (event) => {
    event.preventDefault();
    if (draftFilters.startDate && draftFilters.endDate && draftFilters.startDate > draftFilters.endDate) {
      setFilterError('The start date must be on or before the end date.');
      return;
    }
    setFilterError('');
    setFilters({
      actionType: draftFilters.actionType,
      startDate: draftFilters.startDate,
      endDate: draftFilters.endDate,
      search: draftFilters.search.trim(),
    });
  };

  const clearFilters = () => {
    setDraftFilters(EMPTY_FILTERS);
    setFilters(EMPTY_FILTERS);
    setFilterError('');
  };

  const hasFilters = Object.values(draftFilters).some(Boolean);

  return (
    <section className="page sah-page">
      <div className="sah-topbar">
        <Link to="/dashboard" className="records-back-link">
          ← Back to Dashboard
        </Link>
        <button
          type="button"
          className="btn-secondary btn-sm"
          onClick={() => setRefreshVersion((current) => current + 1)}
          disabled={loading}
        >
          Refresh
        </button>
      </div>

      <header className="page-header-container">
        <div className="page-title-group">
          <p className="eyebrow">Coordinator / Administrator · Requirements 124–125</p>
          <h1>Schedule Activity History</h1>
          <p className="page-subtitle">
            Review advising schedule processing and reopening activity. Filter by action and date, or search for a
            student or staff member.
          </p>
        </div>
      </header>

      <form
        className="sah-filter-panel"
        role="search"
        aria-label="Filter schedule activity history"
        onSubmit={submitFilters}
      >
        <div className="sah-filter-field">
          <label htmlFor="sah-action">Action type</label>
          <select
            id="sah-action"
            className="form-control"
            value={draftFilters.actionType}
            onChange={(event) => updateDraftFilter('actionType', event.target.value)}
          >
            <option value="">All actions</option>
            <option value="processed">Schedule processed</option>
            <option value="reopened">Schedule reopened</option>
          </select>
        </div>
        <div className="sah-filter-field">
          <label htmlFor="sah-start-date">Start date</label>
          <input
            id="sah-start-date"
            className="form-control"
            type="date"
            value={draftFilters.startDate}
            onChange={(event) => updateDraftFilter('startDate', event.target.value)}
          />
        </div>
        <div className="sah-filter-field">
          <label htmlFor="sah-end-date">End date</label>
          <input
            id="sah-end-date"
            className="form-control"
            type="date"
            value={draftFilters.endDate}
            onChange={(event) => updateDraftFilter('endDate', event.target.value)}
          />
        </div>
        <div className="sah-filter-field sah-search-field">
          <label htmlFor="sah-search">Student or staff search</label>
          <input
            id="sah-search"
            className="form-control"
            type="search"
            maxLength={120}
            value={draftFilters.search}
            onChange={(event) => updateDraftFilter('search', event.target.value)}
            placeholder="Student ID, staff name, or GUC email"
          />
        </div>
        <div className="sah-filter-actions">
          <button type="submit" className="btn-primary btn-sm" disabled={loading}>
            Apply filters
          </button>
          <button
            type="button"
            className="btn-secondary btn-sm"
            onClick={clearFilters}
            disabled={loading || (!hasFilters && !filterError)}
          >
            Clear
          </button>
        </div>
      </form>

      {filterError && (
        <div className="sah-feedback sah-feedback--error" role="alert">
          {filterError}
        </div>
      )}

      {error && (
        <div className="sah-feedback sah-feedback--error" role="alert">
          <span>{error}</span>
          <button
            type="button"
            className="btn-secondary btn-sm"
            onClick={() => setRefreshVersion((current) => current + 1)}
          >
            Retry
          </button>
        </div>
      )}

      <div className="sah-summary" aria-live="polite">
        {loading ? 'Loading schedule activity…' : `${total} ${total === 1 ? 'activity' : 'activities'} found`}
      </div>

      {!loading && !error && activities.length === 0 && (
        <div className="sah-empty">
          <h2>No schedule activity found</h2>
          <p>
            {Object.values(filters).some(Boolean)
              ? 'No processing or reopening actions match these filters. Adjust the dates or search terms and try again.'
              : 'Schedule processing and reopening actions will appear here when recorded.'}
          </p>
        </div>
      )}

      {!loading && !error && activities.length > 0 && (
        <div className="sah-table-wrap">
          <table className="sah-table">
            <caption className="sah-visually-hidden">Schedule processing and reopening activity</caption>
            <thead>
              <tr>
                <th scope="col">Date and time</th>
                <th scope="col">Student</th>
                <th scope="col">Action</th>
                <th scope="col">Staff member</th>
                <th scope="col">Academic term</th>
              </tr>
            </thead>
            <tbody>
              {activities.map((activity) => (
                <tr key={activity.id}>
                  <td>{formatDateTime(activity.occurredAt)}</td>
                  <td>
                    <span className="sah-cell-primary">{activity.student?.studentId || 'Student unavailable'}</span>
                    {activity.student?.fullName && <span className="sah-cell-sub">{activity.student.fullName}</span>}
                  </td>
                  <td>{activity.actionLabel || ACTION_LABELS[activity.actionType] || activity.actionType}</td>
                  <td>
                    {activity.staffMember ? (
                      <>
                        <span className="sah-cell-primary">{activity.staffMember.fullName}</span>
                        <span className="sah-cell-sub">{activity.staffMember.email}</span>
                        <span className="sah-cell-role">{formatRole(activity.staffMember.role)}</span>
                      </>
                    ) : (
                      <span className="sah-cell-sub">Not recorded</span>
                    )}
                  </td>
                  <td>
                    {activity.term
                      ? `${activity.term.season || ''} ${activity.term.academicYear || ''}`.trim()
                      : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
