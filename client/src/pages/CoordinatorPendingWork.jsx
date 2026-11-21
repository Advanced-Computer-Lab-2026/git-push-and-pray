import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import apiClient from '../services/apiClient';
import './CoordinatorPendingWork.css';

const GROUPS = [
  { id: 'studentType', label: 'Student type' },
  { id: 'requestType', label: 'Request type' },
  { id: 'advisor', label: 'Advisor' },
];

const formatGroupLabel = (label) => label === '__unassigned__' ? 'Unassigned' : label;

function WorkTable({ rows, requestOnly }) {
  if (!rows.length) return <p className="pending-work-empty">No students or pending work in this group.</p>;

  return (
    <div className="pending-work-table-wrap">
      <table className="pending-work-table">
        <thead>
          <tr>
            <th>Student name</th>
            <th>Student ID</th>
            <th>GUC email</th>
            <th>Student type</th>
            <th>Assigned advisor</th>
            <th>Workflow status</th>
            <th>Blocking step</th>
            <th>Pending requests</th>
            <th>Action</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((student, index) => {
            const requests = requestOnly ? [student.request] : student.pendingRequests;
            return (
              <tr key={`${student.id}-${student.request?.id || index}`}>
                <td>{student.fullName || 'Name unavailable'}</td>
                <td>{student.studentId || '—'}</td>
                <td>{student.email || '—'}</td>
                <td>{student.studentType}</td>
                <td>{student.advisor?.fullName || 'Unassigned'}</td>
                <td><span className="pending-work-status">{student.status || '—'}</span></td>
                <td>{student.blockingStep || '—'}</td>
                <td>
                  <div className="pending-work-badges">
                    {requests.length ? requests.map((request, badgeIndex) => (
                      <span className="pending-work-badge" key={`${request.type}-${request.id || badgeIndex}`}>
                        {request.type}{request.status ? ` · ${request.status}` : ''}
                      </span>
                    )) : <span>None</span>}
                  </div>
                </td>
                <td>
                  <div className="pending-work-actions">
                    {requests.filter((request) => request.link).map((request, actionIndex) => (
                      <Link
                        key={`${request.type}-${actionIndex}`}
                        to={request.link}
                        className="pending-work-action"
                      >
                        Review {request.type}
                      </Link>
                    ))}
                    {!requests.length && <span>—</span>}
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default function CoordinatorPendingWork() {
  const [dashboard, setDashboard] = useState(null);
  const [grouping, setGrouping] = useState('studentType');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { data } = await apiClient.get('/coordinator/pending-work');
      setDashboard(data.data);
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Could not load coordinator pending work.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const groupedData = dashboard?.[
    grouping === 'studentType' ? 'byStudentType' : grouping === 'requestType' ? 'byRequestType' : 'byAdvisor'
  ] || {};

  return (
    <main className="pending-work-page">
      <Link className="pending-work-back" to="/dashboard">← Back to dashboard</Link>
      <header className="pending-work-header">
        <div>
          <p className="pending-work-eyebrow">Coordinator workspace</p>
          <h1>Pending Work</h1>
          <p>System-derived student status, blocking steps, and requests awaiting action.</p>
        </div>
        <button type="button" onClick={loadDashboard} disabled={loading}>Refresh</button>
      </header>

      {dashboard && (
        <section className="pending-work-metrics" aria-label="Pending work summary">
          <article><span>Total students</span><strong>{dashboard.metrics.totalStudents}</strong></article>
          <article><span>Open advising schedules</span><strong>{dashboard.metrics.openAdvisingSchedules}</strong></article>
          <article><span>Pending requests</span><strong>{dashboard.metrics.pendingRequests}</strong></article>
        </section>
      )}

      <nav className="pending-work-tabs" aria-label="Group pending work">
        {GROUPS.map((group) => (
          <button
            type="button"
            key={group.id}
            className={grouping === group.id ? 'is-active' : ''}
            aria-pressed={grouping === group.id}
            onClick={() => setGrouping(group.id)}
          >
            {group.label}
          </button>
        ))}
      </nav>

      {error && <div className="pending-work-error" role="alert">{error}</div>}
      {loading ? (
        <p role="status" className="pending-work-empty">Loading pending work…</p>
      ) : Object.keys(groupedData).length === 0 ? (
        <p className="pending-work-empty">No matching work was found.</p>
      ) : (
        <div className="pending-work-groups">
          {Object.entries(groupedData).map(([label, group]) => {
            const rows = grouping === 'advisor' ? group.students : group;
            const heading = grouping === 'advisor' ? group.advisorName : formatGroupLabel(label);
            return (
            <section className="pending-work-group" key={label}>
              <h2>{heading} <span>{rows.length}</span></h2>
              <WorkTable rows={rows} requestOnly={grouping === 'requestType'} />
            </section>
            );
          })}
        </div>
      )}
    </main>
  );
}
