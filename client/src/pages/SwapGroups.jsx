import { useEffect, useRef, useState } from 'react';
import { getProcessedSchedule, getSwapGroups } from '../services/scheduleService';
import { submitSwapRequest } from '../services/swapService';
import './SwapGroups.css';
import './SwapRequests.css';
import PageHero from '../components/common/PageHero';
import Modal from '../components/common/Modal';

const SESSION_TYPES = [
  { key: 'lecture', label: 'Lecture' },
  { key: 'tutorial', label: 'Tutorial' },
  { key: 'lab', label: 'Lab' },
];

const WEEK_DAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];

const getErrorMessage = (error) =>
  error.response?.data?.message || error.message || 'Unable to load eligible swap groups.';

const SUCCESS_MESSAGE = 'Eligible swap groups retrieved.';

// "Saturday", "sat" and "SAT" all map to "Saturday"; anything else is kept as written.
const normalizeDay = (day) => {
  const value = String(day ?? '').trim();
  if (!value) return '';
  return WEEK_DAYS.find((name) => name.slice(0, 3).toLowerCase() === value.slice(0, 3).toLowerCase()) || value;
};

const coursesOf = (group) => (Array.isArray(group?.courses) ? group.courses : []);
const slotsOf = (course) => (Array.isArray(course?.slots) ? course.slots : []);

function groupSummary(group) {
  const sessions = coursesOf(group).flatMap((course) =>
    slotsOf(course).map((slot) => ({ ...slot, day: normalizeDay(slot.day), courseCode: course.courseCode })),
  );
  const usedDays = new Set(sessions.map((session) => session.day).filter(Boolean));
  const extraDays = [...usedDays].filter((day) => !WEEK_DAYS.includes(day));
  // Friday is shown only when the group actually meets on Friday.
  const days = [...WEEK_DAYS.filter((day) => day !== 'Friday' || usedDays.has('Friday')), ...extraDays];
  const byDay = days.map((day) => ({
    day,
    sessions: sessions
      .filter((session) => session.day === day)
      .sort((left, right) => String(left.startTime ?? '').localeCompare(String(right.startTime ?? ''))),
  }));
  const credits = coursesOf(group).reduce((total, course) => total + (Number(course.creditHours) || 0), 0);
  return {
    byDay,
    sessionCount: sessions.length,
    teachingDays: byDay.filter((entry) => entry.sessions.length > 0).map((entry) => entry.day),
    credits,
  };
}

const SwapIcon = () => (
  <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="m16 3 4 4-4 4" /><path d="M20 7H4" /><path d="m8 21-4-4 4-4" /><path d="M4 17h16" />
  </svg>
);

function WeekOverview({ byDay }) {
  return (
    <div className="swap-week" aria-label="Week overview">
      {byDay.map(({ day, sessions }) => (
        <div key={day} className={`swap-week-day ${sessions.length === 0 ? 'is-free' : ''}`}>
          <div className="swap-week-day-name">
            <span className="swap-week-day-short" aria-hidden="true">{day.slice(0, 3)}</span>
            <span className="swap-week-day-full">{day}</span>
          </div>
          <div className="swap-week-sessions">
            {sessions.length === 0 && <span className="swap-week-free">Free</span>}
            {sessions.map((session, index) => (
              <span
                key={`${session.courseCode}-${session.type}-${session.startTime}-${index}`}
                className={`swap-week-session ${String(session.type ?? '').toLowerCase()}`}
              >
                <span className="swap-week-code">{session.courseCode}</span>
                <span className="swap-week-time">{session.startTime || '-'}</span>
              </span>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function CourseScheduleTable({ course }) {
  const slots = slotsOf(course);
  const rows = SESSION_TYPES.flatMap(({ key, label }) => {
    const matchingSlots = slots.filter((slot) => String(slot.type ?? '').toLowerCase() === key);
    return matchingSlots.length > 0
      ? matchingSlots.map((slot) => ({ key, label, slot }))
      : [{ key, label, slot: null }];
  });

  return (
    <section className="swap-course">
      <header className="swap-course-header">
        <h3>
          <span className="swap-course-code">{course.courseCode}</span>
          <span className="swap-course-name">{course.courseName}</span>
        </h3>
        {course.creditHours != null && (
          <span className="swap-course-credits">{course.creditHours} CH</span>
        )}
      </header>
      <div className="swap-table-wrap">
        <table className="swap-table">
          <thead>
            <tr>
              {['Session', 'Day', 'Start time', 'End time', 'Room', 'Instructor'].map((heading) => (
                <th key={heading} scope="col">{heading}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ key, label, slot }, index) => (
              <tr key={`${label}-${slot?.day ?? 'empty'}-${slot?.startTime ?? ''}-${index}`} className={slot ? '' : 'is-empty'}>
                <td data-label="Session"><span className={`swap-type-pill ${key}`}>{label}</span></td>
                <td data-label="Day">{slot?.day || '-'}</td>
                <td data-label="Start time" className="is-mono">{slot?.startTime || '-'}</td>
                <td data-label="End time" className="is-mono">{slot?.endTime || '-'}</td>
                <td data-label="Room" className="is-mono">{slot?.room || '-'}</td>
                <td data-label="Instructor">{slot?.instructor || '-'}</td>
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
  const [selectedIndex, setSelectedIndex] = useState(0);
  const tabRefs = useRef([]);
  const [current, setCurrent] = useState(null);
  const [desired, setDesired] = useState([]);
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState('');
  const [submitError, setSubmitError] = useState('');

  useEffect(() => {
    let cancelled = false;
    getProcessedSchedule()
      .then((response) => {
        if (!cancelled && response?.success) setCurrent(response.data);
      })
      .catch(() => {
        if (!cancelled) setCurrent(null);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const toggleDesired = (groupNumber) => {
    setNotice('');
    setSubmitError('');
    setDesired((list) =>
      list.includes(groupNumber) ? list.filter((item) => item !== groupNumber) : [...list, groupNumber],
    );
  };

  const handleSubmitRequest = async () => {
    setSubmitting(true);
    setSubmitError('');
    try {
      const response = await submitSwapRequest(desired);
      if (!response?.success) throw new Error(response?.message || 'Failed to submit the swap request.');
      setNotice(`Swap request submitted for group${desired.length > 1 ? 's' : ''} ${desired.join(', ')}. Eligible students can now see it.`);
      setDesired([]);
    } catch (requestError) {
      setSubmitError(requestError.response?.data?.message || requestError.message || 'Failed to submit the swap request.');
    } finally {
      setSubmitting(false);
      setConfirming(false);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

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
  const safeIndex = Math.min(selectedIndex, Math.max(groups.length - 1, 0));
  const selected = groups[safeIndex];
  const summary = selected ? groupSummary(selected) : null;

  // Roving focus between group tabs (arrow keys, Home, End).
  const handleTabKeyDown = (event) => {
    const keys = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 };
    let next = null;
    if (keys[event.key]) next = (safeIndex + keys[event.key] + groups.length) % groups.length;
    if (event.key === 'Home') next = 0;
    if (event.key === 'End') next = groups.length - 1;
    if (next === null) return;
    event.preventDefault();
    setSelectedIndex(next);
    tabRefs.current[next]?.focus();
  };

  return (
    <main className="swap-page">
      <PageHero
        iconPath="/swap-groups"
        title="Eligible Swap Groups"
        subtitle="Groups that take exactly the courses in your processed schedule. Compare when and where each one meets."
        actions={!loading && !error && groups.length > 0 ? (
          <span className="swap-page-count">
            <strong>{groups.length}</strong> {groups.length === 1 ? 'group' : 'groups'} available
          </span>
        ) : null}
      />

      {loading && (
        <div className="swap-loading">
          <p role="status" className="swap-sr">Loading eligible swap groups...</p>
          <div className="swap-skeleton swap-skeleton-rail" aria-hidden="true" />
          <div className="swap-skeleton swap-skeleton-panel" aria-hidden="true" />
        </div>
      )}

      {error && <p className="swap-alert" role="alert">{error}</p>}
      {notice && <p className="sw-notice sw-notice-ok" role="status">{notice}</p>}
      {submitError && <p className="sw-notice sw-notice-error" role="alert">{submitError}</p>}

      {!loading && !error && result && groups.length === 0 && (
        <div className="swap-empty">
          <span className="swap-empty-icon"><SwapIcon /></span>
          <p className="swap-empty-title">No eligible swap groups yet.</p>
          {noProcessedSchedule && <p className="swap-empty-hint">{message}</p>}
          {!noProcessedSchedule && message && message !== SUCCESS_MESSAGE && (
            <p className="swap-empty-hint">{message}</p>
          )}
        </div>
      )}

      {!loading && !error && groups.length > 0 && (
        <div className="swap-layout">
          <div className="swap-rail" role="tablist" aria-label="Eligible groups" aria-orientation="vertical">
            {groups.map((group, index) => {
              const info = groupSummary(group);
              const active = index === safeIndex;
              return (
                <button
                  key={group.groupNumber}
                  ref={(node) => { tabRefs.current[index] = node; }}
                  type="button"
                  role="tab"
                  id={`swap-tab-${index}`}
                  aria-selected={active}
                  aria-controls="swap-group-panel"
                  tabIndex={active ? 0 : -1}
                  className={`swap-rail-item ${active ? 'is-active' : ''}`}
                  onClick={() => setSelectedIndex(index)}
                  onKeyDown={handleTabKeyDown}
                >
                  <span className="swap-rail-number">{group.groupNumber}</span>
                  <span className="swap-rail-text">
                    <span className="swap-rail-title">Group {group.groupNumber}</span>
                    <span className="swap-rail-meta">
                      {coursesOf(group).length} courses · {info.teachingDays.length} days
                    </span>
                    {desired.includes(group.groupNumber) && <span className="sw-desired-tag">Desired</span>}
                  </span>
                </button>
              );
            })}
          </div>

          <section
            key={selected.groupNumber}
            id="swap-group-panel"
            className="swap-panel"
            role="tabpanel"
            aria-labelledby={`swap-tab-${safeIndex}`}
          >
            <header className="swap-panel-header">
              <h2>Group {selected.groupNumber}</h2>
              <dl className="swap-stats">
                <div><dt>Courses</dt><dd>{coursesOf(selected).length}</dd></div>
                <div><dt>Sessions</dt><dd>{summary.sessionCount}</dd></div>
                <div><dt>Campus days</dt><dd>{summary.teachingDays.length}</dd></div>
                {summary.credits > 0 && <div><dt>Credit hours</dt><dd>{summary.credits}</dd></div>}
              </dl>
              <button
                type="button"
                className={desired.includes(selected.groupNumber) ? 'btn-sm btn-secondary' : 'btn-sm btn-primary'}
                aria-pressed={desired.includes(selected.groupNumber)}
                onClick={() => toggleDesired(selected.groupNumber)}
              >
                {desired.includes(selected.groupNumber) ? 'Remove from my request' : 'Add to my swap request'}
              </button>
            </header>

            <WeekOverview byDay={summary.byDay} />

            <div className="swap-courses">
              {coursesOf(selected).map((course) => (
                <CourseScheduleTable
                  key={`${selected.groupNumber}-${course.courseCode}`}
                  course={course}
                />
              ))}
            </div>
          </section>
        </div>
      )}

      {!loading && !error && groups.length > 0 && (
        <footer className="sw-submit-bar">
          <span className="muted">
            Your current group: <strong>{current?.groupNumber ?? '—'}</strong>
            {' · '}
            {desired.length === 0
              ? 'Add one or more groups you would like to move into.'
              : `Desired: ${desired.join(', ')}`}
          </span>
          <button
            type="button"
            className="btn-primary"
            disabled={desired.length === 0 || submitting}
            onClick={() => setConfirming(true)}
          >
            Submit swap request
          </button>
        </footer>
      )}

      <Modal
        isOpen={confirming}
        onClose={() => setConfirming(false)}
        title="Submit whole-schedule swap request?"
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={() => setConfirming(false)}>
              Cancel
            </button>
            <button type="button" className="btn-primary" disabled={submitting} onClick={handleSubmitRequest}>
              {submitting ? 'Submitting…' : 'Submit request'}
            </button>
          </>
        }
      >
        <div className="sw-confirm">
          <p>
            Your current group <strong>{current?.groupNumber ?? '—'}</strong> and its complete schedule are
            attached automatically from your processed schedule and cannot be edited.
          </p>
          {Array.isArray(current?.week) && current.week.some((day) => day.sessions?.length) && (
            <div className="sw-week">
              {current.week.filter((day) => day.sessions?.length).map((day) => (
                <div key={day.day} className="sw-week-day">
                  <h4>{day.day}</h4>
                  <ul>
                    {day.sessions.map((session, index) => (
                      <li key={`${session.courseCode}-${index}`}>
                        <strong>{session.courseCode}</strong>
                        <span className="sw-session-type">{session.type}</span>
                        <span>
                          {session.startTime}–{session.endTime}
                        </span>
                        <span className="muted">{session.room}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
          <p>
            Desired groups: <strong>{desired.join(', ')}</strong>
          </p>
          <p className="muted">
            You can have only one active swap request. It stays open until another eligible student completes
            it, you withdraw it, or the swap deadline passes.
          </p>
        </div>
      </Modal>
    </main>
  );
}
