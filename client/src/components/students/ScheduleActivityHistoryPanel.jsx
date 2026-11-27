import { useEffect, useState } from 'react';
import { getStudentScheduleHistory } from '../../services/scheduleHistoryService';
import LoadingState from '../common/LoadingState';

const formatTimestamp = (value) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Date unavailable' : date.toLocaleString();
};

export default function ScheduleActivityHistoryPanel({ studentId }) {
  const [activities, setActivities] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    getStudentScheduleHistory(studentId)
      .then((result) => {
        // Tolerate an unexpected response shape instead of crashing the dialog.
        if (active) setActivities(Array.isArray(result?.activities) ? result.activities : []);
      })
      .catch((requestError) => {
        if (active) setError(requestError.response?.data?.message || 'Could not load schedule activity history.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [studentId]);

  return (
    <section className="schedule-activity-panel" aria-label="Schedule activity history">
      <h3>Schedule activity history</h3>
      {error && <p role="alert">{error}</p>}
      {loading ? (
        <LoadingState as="p" label="Loading schedule history" />
      ) : error ? null : activities.length === 0 ? (
        <p>No processing or reopening actions have been recorded.</p>
      ) : (
        <ol>
          {activities.map((activity) => (
            <li key={activity._id}>
              <strong>{activity.action} · Version {activity.scheduleVersion}</strong>
              <span>{formatTimestamp(activity.timestamp)} · {activity.staffFullName} ({activity.staffRole})</span>
              <span>{activity.staffEmail}</span>
              {activity.action === 'Reopened' && <p>{activity.reopeningReason}</p>}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
