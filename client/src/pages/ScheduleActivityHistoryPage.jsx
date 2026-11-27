import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getScheduleActivityHistory } from '../services/scheduleHistoryService';
import './ScheduleActivityHistoryPage.css';
import PageHero from '../components/common/PageHero';
import LoadingState from '../components/common/LoadingState';

const EMPTY_FILTERS = { action: '', startDate: '', endDate: '', search: '' };
const formatTimestamp = (value) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Date unavailable' : date.toLocaleString();
};

export default function ScheduleActivityHistoryPage() {
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [activities, setActivities] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadHistory = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await getScheduleActivityHistory(filters);
      setActivities(result.activities);
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Could not load schedule activity history.');
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => { loadHistory(); }, [loadHistory]);

  const updateFilter = (event) => {
    const { name, value } = event.target;
    setFilters((current) => ({ ...current, [name]: value }));
  };

  return (
    <main className="schedule-history-page">
      <Link to="/dashboard" className="schedule-history-back page-nav-control">← Back to dashboard</Link>
      <PageHero
        eyebrow="Coordinator / Administrator"
        iconPath="/schedule-activity-history"
        title="Schedule Processing History"
        actions={<button type="button" onClick={loadHistory} disabled={loading}>Refresh</button>}
      />

      <form className="schedule-history-filters" onSubmit={(event) => event.preventDefault()}>
        <label>
          Action
          <select className="filter-control" name="action" value={filters.action} onChange={updateFilter}>
            <option value="">All actions</option>
            <option value="Processed">Processed</option>
            <option value="Reopened">Reopened</option>
          </select>
        </label>
        <label>
          Start date
          <input className="filter-control" type="date" name="startDate" value={filters.startDate} onChange={updateFilter} />
        </label>
        <label>
          End date
          <input className="filter-control" type="date" name="endDate" value={filters.endDate} onChange={updateFilter} />
        </label>
        <label>
          Search student or staff
          <input
            type="search"
            className="filter-control" name="search"
            value={filters.search}
            onChange={updateFilter}
            placeholder="Name, student ID, or email"
          />
        </label>
        <button type="button" onClick={() => setFilters(EMPTY_FILTERS)}>Clear filters</button>
      </form>

      {error && <p className="schedule-history-error" role="alert">{error}</p>}
      {loading ? (
        <LoadingState as="p" label="Loading schedule activity history" />
      ) : (
        <div className="schedule-history-table-wrap">
          <table className="schedule-history-table">
            <thead>
              <tr>
                <th>Student ID</th>
                <th>Action</th>
                <th>Version</th>
                <th>Staff name</th>
                <th>Email</th>
                <th>Role</th>
                <th>Timestamp</th>
                <th>Reopening reason</th>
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
              {activities.length === 0 && (
                <tr><td colSpan="8">No schedule activity matches these filters.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}
