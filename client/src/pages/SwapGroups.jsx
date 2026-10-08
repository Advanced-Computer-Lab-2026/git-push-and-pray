// Req 34 - view eligible destination groups and their complete weekly schedules
import { fetchEligibleSwapGroups } from '../api/scheduleApi.js';
import BackButton from '../components/BackButton.jsx';
import WeeklySchedule from '../components/WeeklySchedule.jsx';
import useFetch from '../hooks/useFetch.js';
import '../styles/scheduling.css';

export default function SwapGroups() {
  const { data, error, loading } = useFetch(fetchEligibleSwapGroups);

  return (
    <main className="page">
      <BackButton />
      <h2>Eligible Groups for a Schedule Swap</h2>

      {loading && <p role="status">Loading eligible groups…</p>}
      {error && (
        <p role="alert" className="alert">
          {error}
        </p>
      )}

      {data && (
        <>
          <p className="muted">
            {data.term.season} {data.term.academicYear} · You are in group{' '}
            <strong>{data.currentGroup.groupNumber}</strong>
          </p>

          <details className="card">
            <summary>My current schedule (group {data.currentGroup.groupNumber})</summary>
            <WeeklySchedule week={data.currentGroup.week} />
          </details>

          {data.eligibleGroups.length === 0 ? (
            <p>
              No group currently has exactly the same subjects as yours, so there is nothing to swap
              into.
            </p>
          ) : (
            <>
              <p>
                {data.eligibleGroups.length} eligible group
                {data.eligibleGroups.length > 1 && 's'} — each has exactly your registered subjects.
              </p>
              {data.eligibleGroups.map((group) => (
                <details key={group.groupNumber} className="card">
                  <summary>
                    Group {group.groupNumber} · {group.major} · Semester {group.semester}
                  </summary>
                  <WeeklySchedule week={group.week} />
                </details>
              ))}
            </>
          )}
        </>
      )}
    </main>
  );
}
