import { useCallback, useEffect, useState } from 'react';
import PageHero from '../components/common/PageHero';
import {
  listOpenSwapRequests,
} from '../services/swapService';
import './SwapRequests.css';

// Requirements 36-39: whole-schedule swap requests for Normal Students.
//   Open Swaps  - anonymous open requests the student may complete (Req 36/37)

const SESSION_TYPES = [
  { key: 'lecture', label: 'Lecture' },
  { key: 'tutorial', label: 'Tutorial' },
  { key: 'lab', label: 'Lab' },
];

const dateTimeFormatter = new Intl.DateTimeFormat('en-GB', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});
const formatDateTime = (value) => {
  if (!value) return '—';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '—' : dateTimeFormatter.format(d);
};

const apiErrorMessage = (error, fallback) =>
  error?.response?.data?.message || error?.message || fallback;

const termLabel = (term) => (term ? `${term.season ?? ''} ${term.academicYear ?? ''}`.trim() : '—');

function CourseScheduleTable({ course }) {
  const slots = Array.isArray(course.slots) ? course.slots : [];
  const rows = SESSION_TYPES.flatMap(({ key, label }) => {
    const matching = slots.filter((slot) => String(slot.type ?? '').toLowerCase() === key);
    return matching.length > 0 ? matching.map((slot) => ({ label, slot })) : [{ label, slot: null }];
  });

  return (
    <div className="sw-course">
      <h4>
        {course.courseCode} <span className="sw-course-name">{course.courseName}</span>
      </h4>
      <div className="sw-table-wrap">
        <table className="sw-table">
          <thead>
            <tr>
              {['Session', 'Day', 'Start', 'End', 'Room', 'Instructor'].map((heading) => (
                <th key={heading}>{heading}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ label, slot }, index) => (
              <tr key={`${label}-${index}`}>
                <td className="sw-session-label">{label}</td>
                <td>{slot?.day || '—'}</td>
                <td>{slot?.startTime || '—'}</td>
                <td>{slot?.endTime || '—'}</td>
                <td>{slot?.room || '—'}</td>
                <td>{slot?.instructor || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function GroupSchedule({ courses }) {
  const list = Array.isArray(courses) ? courses : [];
  if (list.length === 0) return <p className="muted">No schedule details available.</p>;
  return (
    <div className="sw-group-schedule">
      {list.map((course) => (
        <CourseScheduleTable key={course.courseCode} course={course} />
      ))}
    </div>
  );
}

function OpenSwapsTab({ onError }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState([]);

  const fetchItems = useCallback(() => {
    setLoading(true);
    listOpenSwapRequests()
      .then((res) => {
        if (res?.success) setItems(res.data || []);
        else onError(res?.message || 'Could not load open swap requests.');
      })
      .catch((error) => onError(apiErrorMessage(error, 'Unable to load open swap requests.')))
      .finally(() => setLoading(false));
  }, [onError]);

  useEffect(fetchItems, [fetchItems]);

  if (loading) return <div className="sw-loading">Loading open swap requests…</div>;

  return (
    <div className="sw-tab-panel">
      <p className="muted sw-hint">
        These requests come from students whose desired groups include your current group and who take exactly
        your courses. The requester stays anonymous.
      </p>
      {items.length === 0 ? (
        <div className="sw-empty">No open swap requests match your group and course set right now.</div>
      ) : (
        <div className="sw-group-list">
          {items.map((item) => {
            const isOpen = expanded.includes(item.id);
            return (
              <article key={item.id} className="sw-group-card">
                <header className="sw-group-head">
                  <div className="sw-group-title">
                    <h3>Move into Group {item.requesterGroupNumber}</h3>
                    <span className="muted">
                      {termLabel(item.term)} · posted {formatDateTime(item.submittedAt)} · desired groups:{' '}
                      {item.desiredGroups.join(', ')}
                    </span>
                  </div>
                  <div className="sw-head-actions">
                    <button
                      type="button"
                      className="btn-sm btn-secondary"
                      onClick={() => setExpanded((prev) => (prev.includes(item.id) ? prev.filter((id) => id !== item.id) : [...prev, item.id]))}
                    >
                      {isOpen ? 'Hide schedule' : 'View schedule'}
                    </button>
                  </div>
                </header>
                {isOpen && <GroupSchedule courses={item.requesterSchedule} />}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function SwapRequests() {
  const [tab, setTab] = useState('open');
  const [error, setError] = useState('');

  const tabs = [
    { key: 'open', label: 'Open Swaps' },
  ];

  return (
    <main className="page sw-page">
      <PageHero
        iconPath="/swap-groups"
        title="Swap Requests"
        subtitle="Complete an open whole-schedule swap that matches your group and courses, or follow your own requests."
      />

      {error && (
        <div className="sw-notice sw-notice-error" role="alert">
          {error}
        </div>
      )}

      <div className="tab-bar" role="tablist">
        {tabs.map((item) => (
          <button
            key={item.key}
            type="button"
            role="tab"
            aria-selected={tab === item.key}
            className={`tab-btn${tab === item.key ? ' active' : ''}`}
            onClick={() => {
              setTab(item.key);
              setError('');
            }}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === 'open' && <OpenSwapsTab onError={setError} />}
    </main>
  );
}
