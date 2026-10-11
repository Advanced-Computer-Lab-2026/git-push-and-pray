import { useEffect, useState } from 'react';
import { getSwapGroups } from '../services/scheduleService';

const SESSION_TYPES = [
  { key: 'lecture', label: 'Lecture' },
  { key: 'tutorial', label: 'Tutorial' },
  { key: 'lab', label: 'Lab' },
];

const getErrorMessage = (error) =>
  error.response?.data?.message || error.message || 'Unable to load eligible swap groups.';

function CourseScheduleTable({ course }) {
  const slots = Array.isArray(course.slots) ? course.slots : [];
  const rows = SESSION_TYPES.flatMap(({ key, label }) => {
    const matchingSlots = slots.filter((slot) => String(slot.type ?? '').toLowerCase() === key);
    return matchingSlots.length > 0
      ? matchingSlots.map((slot) => ({ label, slot }))
      : [{ label, slot: null }];
  });

  return (
    <section style={{ marginTop: '1rem' }}>
      <h3>{course.courseCode} - {course.courseName}</h3>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ borderCollapse: 'collapse', minWidth: '640px', width: '100%' }}>
          <thead>
            <tr>
              {['Session', 'Day', 'Start time', 'End time', 'Room', 'Instructor'].map((heading) => (
                <th key={heading} scope="col" style={{ borderBottom: '1px solid #bbb', padding: '0.65rem', textAlign: 'left' }}>
                  {heading}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ label, slot }, index) => (
              <tr key={`${label}-${slot?.day ?? 'empty'}-${slot?.startTime ?? ''}-${index}`}>
                <td style={{ padding: '0.65rem' }}>{label}</td>
                <td style={{ padding: '0.65rem' }}>{slot?.day || '-'}</td>
                <td style={{ padding: '0.65rem' }}>{slot?.startTime || '-'}</td>
                <td style={{ padding: '0.65rem' }}>{slot?.endTime || '-'}</td>
                <td style={{ padding: '0.65rem' }}>{slot?.room || '-'}</td>
                <td style={{ padding: '0.65rem' }}>{slot?.instructor || '-'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export default function SwapGroups() {
  const [result, setResult] = useState(null);
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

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

  return (
    <main style={{ margin: '0 auto', maxWidth: '960px', padding: '1.5rem' }}>
      <h1>Eligible Swap Groups</h1>

      {loading && <p role="status">Loading eligible swap groups...</p>}
      {error && <p role="alert">{error}</p>}

      {!loading && !error && noProcessedSchedule && <p>{message}</p>}
      {!loading && !error && result && groups.length === 0 && (
        <p>No eligible swap groups yet.</p>
      )}

      {!loading && !error && groups.map((group) => (
        <section key={group.groupNumber} style={{ borderBottom: '1px solid #bbb', padding: '1rem 0' }}>
          <h2>Group {group.groupNumber}</h2>
          {(Array.isArray(group.courses) ? group.courses : []).map((course) => (
            <CourseScheduleTable
              key={`${group.groupNumber}-${course.courseCode}`}
              course={course}
            />
          ))}
        </section>
      ))}
    </main>
  );
}