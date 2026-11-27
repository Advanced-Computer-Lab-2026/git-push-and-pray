import { useEffect, useState } from 'react';
import {
  exportScheduleActivityHistoryCsv,
  listScheduleActivityHistory,
} from '../services/scheduleActivityHistoryService';
import './ScheduleActivityHistory.css';
import PageHero from '../components/common/PageHero';
import LoadingState from '../components/common/LoadingState';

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

async function getExportErrorMessage(error) {
  const responseData = error?.response?.data;
  if (responseData && typeof responseData.text === 'function') {
    try {
      const responseText = await responseData.text();
      if (responseText) {
        try {
          return JSON.parse(responseText).message || responseText;
        } catch {
          return responseText;
        }
      }
    } catch (readError) {
      return readError?.message || 'Failed to export schedule activity history.';
    }
  }
  return responseData?.message || error?.message || 'Failed to export schedule activity history.';
}

function getExportFilename(contentDisposition) {
  const filename = /filename="?([^";]+)"?/i.exec(contentDisposition || '')?.[1];
  return filename || `schedule-activity-history-${new Date().toISOString().slice(0, 10)}.csv`;
}

export default function ScheduleActivityHistory() {
  const [draftFilters, setDraftFilters] = useState(EMPTY_FILTERS);
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [activities, setActivities] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [exportError, setExportError] = useState('');
  const [exportNotice, setExportNotice] = useState('');
  const [exporting, setExporting] = useState(false);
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

  const exportHistory = async () => {
    setExporting(true);
    setExportError('');
    setExportNotice('');
    try {
      const response = await exportScheduleActivityHistoryCsv(filters);
      if (!(response.data instanceof Blob)) {
        throw new Error('The server did not return a CSV file.');
      }

      const downloadUrl = URL.createObjectURL(response.data);
      const anchor = document.createElement('a');
      anchor.href = downloadUrl;
      anchor.download = getExportFilename(response.headers?.['content-disposition']);
      anchor.style.display = 'none';
      document.body.appendChild(anchor);
      try {
        anchor.click();
      } finally {
        anchor.remove();
        URL.revokeObjectURL(downloadUrl);
      }
      setExportNotice(`Schedule activity history exported as ${anchor.download}.`);
    } catch (exportFailure) {
      setExportError(await getExportErrorMessage(exportFailure));
    } finally {
      setExporting(false);
    }
  };

  const hasFilters = Object.values(draftFilters).some(Boolean);

  return (
    <section className="page sah-page" aria-busy={loading || exporting}>
      <PageHero
        title="Schedule Activity History"
        subtitle="Review schedule processing and reopening events across students."
        actions={(
          <div className="sah-topbar-actions">
            <button
              type="button"
              className="btn-primary btn-sm"
              onClick={exportHistory}
              disabled={loading || exporting || total === 0}
            >
              {exporting ? 'Exporting…' : 'Export CSV'}
            </button>
            <button
              type="button"
              className="btn-secondary btn-sm"
              onClick={() => setRefreshVersion((current) => current + 1)}
              disabled={loading || exporting}
            >
              Refresh
            </button>
          </div>
        )}
      />

      <form
        className="sah-filter-panel"
        role="search"
        aria-label="Filter schedule activity history"
        onSubmit={submitFilters}
      >
        <div className="sah-filter-heading">
          <div>
            <h2>Filter activity</h2>
            <p>Narrow results by action, date, or student and staff details.</p>
          </div>
        </div>
        <div className="sah-filter-grid">
          <div className="sah-filter-field sah-search-field">
            <label htmlFor="sah-search">Student or staff search</label>
            <input
              id="sah-search"
              className="filter-control"
              type="search"
              maxLength={120}
              value={draftFilters.search}
              onChange={(event) => updateDraftFilter('search', event.target.value)}
              placeholder="Student ID, name, or GUC email"
            />
          </div>
          <div className="sah-filter-field">
            <label htmlFor="sah-action">Action type</label>
            <select
              id="sah-action"
              className="filter-control"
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
              className="filter-control"
              type="date"
              value={draftFilters.startDate}
              onChange={(event) => updateDraftFilter('startDate', event.target.value)}
            />
          </div>
          <div className="sah-filter-field">
            <label htmlFor="sah-end-date">End date</label>
            <input
              id="sah-end-date"
              className="filter-control"
              type="date"
              value={draftFilters.endDate}
              onChange={(event) => updateDraftFilter('endDate', event.target.value)}
            />
          </div>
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

      {exportError && (
        <div className="sah-feedback sah-feedback--error" role="alert">
          <span>{exportError}</span>
          <button type="button" className="btn-secondary btn-sm" onClick={exportHistory} disabled={exporting}>
            Retry export
          </button>
        </div>
      )}

      {exportNotice && (
        <div className="sah-feedback sah-feedback--success" role="status">
          {exportNotice}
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
        {loading ? <LoadingState as="span" compact label="Loading schedule activity" /> : `${total} ${total === 1 ? 'activity' : 'activities'} found`}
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
