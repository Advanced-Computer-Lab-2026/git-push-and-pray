import { useEffect, useMemo, useState } from 'react';
import DataTable from '../components/common/DataTable';
import Button from '../components/common/Button';
import { EmptyState, ErrorState, LoadingSkeleton } from '../components/common/States';
import MiniCalendar from '../components/schedules/MiniCalendar';
import { getSwapGroups } from '../services/scheduleService';
import './SwapGroups.css';

const SESSION_TYPES = [
  { key: 'lecture', label: 'Lecture' },
  { key: 'tutorial', label: 'Tutorial' },
  { key: 'lab', label: 'Lab' },
];
const GROUPS_PER_PAGE = 5;

const getErrorMessage = (error) =>
  error.response?.data?.message || error.message || 'Unable to load eligible swap groups.';

const COLUMNS = [
  { key: 'label', header: 'Session' },
  { key: 'day', header: 'Day' },
  { key: 'time', header: 'Time' },
  { key: 'room', header: 'Room' },
  { key: 'instructor', header: 'Instructor' },
];

function courseRows(course) {
  const slots = Array.isArray(course.slots) ? course.slots : [];
  return SESSION_TYPES.flatMap(({ key, label }) => {
    const matching = slots.filter((slot) => String(slot.type ?? '').toLowerCase() === key);
    return (matching.length > 0 ? matching : [null]).map((slot, index) => ({
      id: `${key}-${index}`,
      label,
      day: slot?.day || '-',
      time: slot?.startTime ? `${slot.startTime}–${slot.endTime || ''}` : '-',
      room: slot?.room || '-',
      instructor: slot?.instructor || '-',
    }));
  });
}

// Every dated slot of a group, flattened for the calendar preview.
function groupSessions(group) {
  return (Array.isArray(group.courses) ? group.courses : []).flatMap((course) =>
    (Array.isArray(course.slots) ? course.slots : [])
      .filter((slot) => slot.day && slot.startTime)
      .map((slot) => ({
        day: slot.day,
        type: String(slot.type ?? '').toLowerCase(),
        startTime: slot.startTime,
        endTime: slot.endTime,
        room: slot.room,
        courseCode: course.courseCode,
        courseName: course.courseName,
      })),
  );
}

function GroupPanel({ group, open }) {
  const courses = Array.isArray(group.courses) ? group.courses : [];
  const sessions = useMemo(() => groupSessions(group), [group]);
  return (
    <details className="swap-group" open={open}>
      <summary>
        <span className="swap-group-title">Group {group.groupNumber}</span>
        <span className="swap-group-count">{courses.length} course{courses.length === 1 ? '' : 's'}</span>
      </summary>
      <div className="swap-group-body">
        <MiniCalendar sessions={sessions} label={`Group ${group.groupNumber} week`} emptyText="This group has no timed sessions." clashNoun="in this group" />
        <div className="swap-courses">
          {courses.map((course) => (
            <section key={`${group.groupNumber}-${course.courseCode}`} aria-label={`${course.courseCode} sessions`}>
              <h3>{course.courseCode} <span>{course.courseName}</span></h3>
              <DataTable columns={COLUMNS} rows={courseRows(course)} caption={`${course.courseCode} sessions in group ${group.groupNumber}`} pageSize={10} />
            </section>
          ))}
        </div>
      </div>
    </details>
  );
}

export default function SwapGroups() {
  const [result, setResult] = useState(null);
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [visible, setVisible] = useState(GROUPS_PER_PAGE);

  useEffect(() => {
    let cancelled = false;

    getSwapGroups()
      .then((response) => {
        if (!response.success) throw new Error(response.message);
        if (!cancelled) {
          setResult(response.data ?? { eligibleGroups: [] });
          setMessage(response.message ?? '');
        }
      })
      .catch((requestError) => {
        if (!cancelled) setError(getErrorMessage(requestError));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const groups = Array.isArray(result?.eligibleGroups) ? result.eligibleGroups : [];
  const noProcessedSchedule = message === 'You do not have a processed schedule yet.';
  const shown = groups.slice(0, visible);

  return (
    <section className="swap-page">
      <header className="page-header-container">
        <div className="page-title-group">
          <h1>Eligible Swap Groups</h1>
          <p className="page-subtitle">Groups whose whole schedule you can move to. Open a group to compare its week.</p>
        </div>
      </header>

      {loading && <LoadingSkeleton lines={4} label="Loading eligible swap groups" />}
      {error && <ErrorState title="Swap groups unavailable" message={error} />}

      {!loading && !error && noProcessedSchedule && <EmptyState title="No processed schedule yet" description={message} />}
      {!loading && !error && result && !noProcessedSchedule && groups.length === 0 && (
        <EmptyState title="No eligible swap groups yet" description="Check back later; groups appear when a compatible one has space." />
      )}

      {!loading && !error && shown.map((group, index) => (
        <GroupPanel key={group.groupNumber} group={group} open={index === 0} />
      ))}

      {!loading && !error && groups.length > shown.length && (
        <div className="swap-more">
          <Button variant="secondary" onClick={() => setVisible((count) => count + GROUPS_PER_PAGE)}>
            View more groups ({groups.length - shown.length} remaining)
          </Button>
        </div>
      )}
    </section>
  );
}
