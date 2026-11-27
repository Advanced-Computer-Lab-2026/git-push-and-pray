import { useEffect, useState } from 'react';
import { getScheduleActivityHistory } from '../services/scheduleHistoryService';
import './ScheduleActivityHistoryPage.css';
import PageHero from '../components/common/PageHero';
import LoadingState from '../components/common/LoadingState';
import SearchField from '../components/common/SearchField';

const EMPTY_FILTERS = { action: '', startDate: '', endDate: '', search: '' };
const dateTimeFormatter = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' });
const formatTimestamp = (value) => {
  if (!value) return 'Date unavailable';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Date unavailable' : dateTimeFormatter.format(date);
};

export default function ScheduleActivityHistoryPage() {
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [refreshCount, setRefreshCount] = useState(0);
  const [activities, setActivities] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    const timer = setTimeout(async () => {
      try {
        const result = await getScheduleActivityHistory({ ...filters, search: filters.search.trim() });
        if (!Array.isArray(result?.activities)) throw new Error('Invalid activity results.');
        if (active) setActivities(result.activities);
      } catch (requestError) {
        if (active) setError(requestError.response?.data?.message || 'Could not load schedule activity history.');
      } finally {
        if (active) setLoading(false);
      }
    }, filters.search ? 250 : 0);
    return () => { active = false; clearTimeout(timer); };
  }, [filters, refreshCount]);

  const hasFilters = Object.values(filters).some(Boolean);

  const updateFilter = (event) => {
    const { name, value } = event.target;
    setFilters((current) => ({ ...current, [name]: value }));
  };

  return (
    <main className="schedule-history-page">
      <PageHero
        iconPath="/schedule-activity-history"
        title="Processing History"
        actions={<button className="btn-secondary" type="button" onClick={() => setRefreshCount((count) => count + 1)} disabled={loading}>Refresh</button>}
      />

      <form className="schedule-history-filters" role="search" aria-label="Filter processing history" onSubmit={(event) => event.preventDefault()}>
        <SearchField id="processing-history-search" label="Search student or staff" value={filters.search}
          onChange={(search) => setFilters((current) => ({ ...current, search }))}
          placeholder="Name, student ID, or email…" maxLength={120} />
        <label className="filter-field">
          Action
          <select className="filter-control" name="action" value={filters.action} onChange={updateFilter}>
            <option value="">All actions</option>
            <option value="Processed">Processed</option>
            <option value="Reopened">Reopened</option>
          </select>
        </label>
        <label className="filter-field">
          Start date
          <input className="filter-control" type="date" name="startDate" value={filters.startDate} onChange={updateFilter} />
        </label>
        <label className="filter-field">
          End date
          <input className="filter-control" type="date" name="endDate" value={filters.endDate} onChange={updateFilter} />
        </label>
        <button className="btn-secondary" type="button" disabled={!hasFilters} onClick={() => setFilters(EMPTY_FILTERS)}>Clear filters</button>
      </form>

      {error && <p className="schedule-history-error" role="alert">{error}</p>}
      {loading ? (
        <LoadingState as="p" label="Loading schedule activity history" />
      ) : error ? null : activities.length === 0 ? (
        <p className="schedule-history-empty" role="status">
          {hasFilters ? 'No processing or reopening actions match these filters.' : 'No processing or reopening actions have been recorded.'}
        </p>
      ) : (
        <div className="schedule-history-table-wrap">
          <table className="schedule-history-table">
            <thead>
              <tr>
                <th scope="col">Student ID</th>
                <th scope="col">Action</th>
                <th scope="col">Version</th>
                <th scope="col">Staff name</th>
                <th scope="col">Email</th>
                <th scope="col">Role</th>
                <th scope="col">Date and time</th>
                <th scope="col">Reopening reason</th>
              </tr>
            </thead>
            <tbody>
              {activities.map((activity) => (
                <tr key={activity._id}>
                  <td>{activity.studentId}</td>
                  <td><span className={`schedule-history-action ${activity.action.toLowerCase()}`}>{activity.action}</span></td>
                  <td>{activity.scheduleVersion}</td>
                  <td>{activity.staffFullName}</td>
                  <td>{activity.staffEmail}</td>
                  <td>{activity.staffRole}</td>
                  <td>{formatTimestamp(activity.timestamp)}</td>
                  <td>{activity.reopeningReason || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}
