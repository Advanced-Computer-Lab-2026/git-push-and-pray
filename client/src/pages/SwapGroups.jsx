import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { getProcessedSchedule, getSwapGroups } from '../services/scheduleService';
import { listMySwapRequests, submitSwapRequest } from '../services/swapService';
import './SwapGroups.css';
import './SwapRequests.css';
import PageHero from '../components/common/PageHero';
import Modal from '../components/common/Modal';
import GroupTimetable, { weekFromCourses } from '../components/schedules/GroupTimetable';

const getErrorMessage = (error) =>
  error.response?.data?.message || error.message || 'Unable to load eligible swap groups.';

const SUCCESS_MESSAGE = 'Eligible swap groups retrieved.';

const coursesOf = (group) => (Array.isArray(group?.courses) ? group.courses : []);

function groupSummary(group) {
  const week = weekFromCourses(coursesOf(group));
  return {
    sessionCount: week.reduce((total, day) => total + day.sessions.length, 0),
    teachingDays: week.filter((day) => day.sessions.length > 0).map((day) => day.day),
    credits: coursesOf(group).reduce((total, course) => total + (Number(course.creditHours) || 0), 0),
  };
}

const SwapIcon = () => (
  <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="m16 3 4 4-4 4" /><path d="M20 7H4" /><path d="m8 21-4-4 4-4" /><path d="M4 17h16" />
  </svg>
);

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
  const [requestedGroups, setRequestedGroups] = useState([]);

  const refreshRequestedGroups = useCallback(
    () =>
      listMySwapRequests()
        .then((response) => {
          if (!response?.success) return;
          const open = (response.data || []).filter((request) => request.role === 'requester' && request.status === 'Open');
          setRequestedGroups(open.flatMap((request) => (request.desiredGroups || []).map((group) => String(group.groupNumber))));
        })
        .catch(() => setRequestedGroups([])),
    [],
  );

  useEffect(() => {
    refreshRequestedGroups();
  }, [refreshRequestedGroups]);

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
      refreshRequestedGroups();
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
  const alreadyRequested = selected ? requestedGroups.includes(String(selected.groupNumber)) : false;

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
                    {requestedGroups.includes(String(group.groupNumber)) && <span className="sw-desired-tag">Requested</span>}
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
              <div className="swap-panel-title">
                <h2>Group {selected.groupNumber}</h2>
                <ul className="swap-summary" aria-label={`Group ${selected.groupNumber} summary`}>
                  <li><strong>{coursesOf(selected).length}</strong> courses</li>
                  <li><strong>{summary.sessionCount}</strong> sessions</li>
                  <li><strong>{summary.teachingDays.length}</strong> campus days</li>
                  {summary.credits > 0 && <li><strong>{summary.credits}</strong> credit hours</li>}
                </ul>
              </div>
              <button
                type="button"
                className={desired.includes(selected.groupNumber) ? 'btn-sm btn-secondary' : 'btn-sm btn-primary'}
                aria-pressed={desired.includes(selected.groupNumber)}
                disabled={alreadyRequested}
                onClick={() => toggleDesired(selected.groupNumber)}
              >
                {alreadyRequested
                  ? 'Already requested'
                  : desired.includes(selected.groupNumber) ? 'Remove from my request' : 'Add to my swap request'}
              </button>
            </header>

            {alreadyRequested && (
              <div className="sw-notice sw-notice-info sw-already-requested" role="status">
                <span>You already submitted a swap request to group {selected.groupNumber}.</span>
                <Link to="/swap-requests" state={{ tab: 'mine' }} className="btn-sm btn-secondary">
                  Manage my requests
                </Link>
              </div>
            )}

            <GroupTimetable courses={coursesOf(selected)} showCourses />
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
            disabled={desired.length === 0 || submitting || alreadyRequested}
            onClick={() => setConfirming(true)}
          >
            Submit swap request
          </button>
        </footer>
      )}

      <Modal
        isOpen={confirming}
        onClose={() => setConfirming(false)}
        className="sw-wide-modal"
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
            <GroupTimetable week={current.week} />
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
