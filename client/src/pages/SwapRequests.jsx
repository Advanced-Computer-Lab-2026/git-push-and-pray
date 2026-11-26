import { useCallback, useEffect, useState } from 'react';
import Badge from '../components/common/Badge';
import Modal from '../components/common/Modal';
import PageHero from '../components/common/PageHero';
import LoadingState from '../components/common/LoadingState';
import {
  completeSwapRequest,
  listMySwapRequests,
  listOpenSwapRequests,
  withdrawSwapRequest,
} from '../services/swapService';
import './SwapRequests.css';

// Requirements 36-39: whole-schedule swap requests for Normal Students.
//   Open Swaps  - anonymous open requests the student may complete (Req 36/37)
//   My Requests - own requests with statuses (Req 38) and withdrawal (Req 39)

const SESSION_TYPES = [
  { key: 'lecture', label: 'Lecture' },
  { key: 'tutorial', label: 'Tutorial' },
  { key: 'lab', label: 'Lab' },
];

const STATUS_BADGE = {
  Open: 'core',
  Completed: 'active',
  Withdrawn: 'elective',
  Expired: 'upcoming',
};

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

function OpenSwapsTab({ onError, onChanged }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState([]);
  const [confirming, setConfirming] = useState(null);
  const [working, setWorking] = useState(false);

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

  const handleComplete = async () => {
    if (!confirming) return;
    setWorking(true);
    try {
      const res = await completeSwapRequest(confirming.id);
      if (res?.success) {
        setConfirming(null);
        onChanged(
          `Swap completed — you moved into group ${res.data?.yourNewGroupNumber ?? ''}.${
            res.data?.withdrewYourOpenRequest ? ' Your own open swap request was withdrawn because your group changed.' : ''
          }`,
        );
        fetchItems();
      } else {
        onError(res?.message || 'Failed to complete the swap.');
      }
    } catch (error) {
      onError(apiErrorMessage(error, 'Failed to complete the swap.'));
      setConfirming(null);
      fetchItems();
    } finally {
      setWorking(false);
    }
  };

  if (loading) return <LoadingState className="sw-loading" label="Loading open swap requests" />;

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
                    <button type="button" className="btn-sm btn-primary" onClick={() => setConfirming(item)}>
                      Complete swap
                    </button>
                  </div>
                </header>
                {isOpen && <GroupSchedule courses={item.requesterSchedule} />}
              </article>
            );
          })}
        </div>
      )}

      <Modal
        isOpen={Boolean(confirming)}
        onClose={() => setConfirming(null)}
        title={`Swap into group ${confirming?.requesterGroupNumber ?? ''}?`}
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={() => setConfirming(null)}>
              Cancel
            </button>
            <button type="button" className="btn-primary" disabled={working} onClick={handleComplete}>
              {working ? 'Completing…' : 'Confirm swap'}
            </button>
          </>
        }
      >
        {confirming && (
          <div className="sw-confirm">
            <p>
              Your whole schedule will be exchanged with group <strong>{confirming.requesterGroupNumber}</strong> —
              every lecture, tutorial and lab slot. Your registered courses stay the same.
            </p>
            <p className="muted">
              The swap succeeds only for the first eligible student who completes it, and only before the
              term's swap deadline.
            </p>
          </div>
        )}
      </Modal>
    </div>
  );
}

function MyRequestsTab({ requests, loading, onWithdraw }) {
  const [detail, setDetail] = useState(null);

  if (loading) return <LoadingState className="sw-loading" label="Loading your swap requests" />;
  if (requests.length === 0) {
    return <div className="sw-empty">You have not submitted or completed any whole-schedule swap request yet.</div>;
  }

  return (
    <div className="sw-tab-panel">
      <div className="sw-table-wrap">
        <table className="sw-table">
          <thead>
            <tr>
              <th>Submitted</th>
              <th>Term</th>
              <th>Current group</th>
              <th>Desired groups</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {requests.map((request) => (
              <tr key={request.id}>
                <td>
                  {formatDateTime(request.createdAt)}
                  {request.role === 'completer' && <span className="sw-role-tag">Completed by you</span>}
                </td>
                <td>{termLabel(request.term)}</td>
                <td>{request.currentGroupNumber}</td>
                <td>{request.desiredGroups.map((g) => g.groupNumber).join(', ')}</td>
                <td>
                  <Badge variant={STATUS_BADGE[request.status] || 'core'}>{request.status}</Badge>
                  {request.status === 'Completed' && request.movedToGroup && (
                    <span className="sw-cell-sub">moved to group {request.movedToGroup}</span>
                  )}
                </td>
                <td className="sw-actions-cell">
                  <button type="button" className="btn-sm btn-secondary" onClick={() => setDetail(request)}>
                    View
                  </button>
                  {request.role === 'requester' && request.status === 'Open' && (
                    <button type="button" className="btn-sm btn-danger" onClick={() => onWithdraw(request)}>
                      Withdraw
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Modal
        isOpen={Boolean(detail)}
        onClose={() => setDetail(null)}
        title={detail?.role === 'completer' ? 'Swap you completed' : `Swap request · Group ${detail?.currentGroupNumber ?? ''}`}
      >
        {detail && (
          <div className="sw-detail">
            <dl className="sw-detail-meta">
              <div>
                <dt>Status</dt>
                <dd>
                  <Badge variant={STATUS_BADGE[detail.status] || 'core'}>{detail.status}</Badge>
                </dd>
              </div>
              <div>
                <dt>Term</dt>
                <dd>{termLabel(detail.term)}</dd>
              </div>
              <div>
                <dt>Submitted</dt>
                <dd>{formatDateTime(detail.createdAt)}</dd>
              </div>
              <div>
                <dt>Completed</dt>
                <dd>{formatDateTime(detail.completedAt)}</dd>
              </div>
            </dl>
            {detail.role === 'completer' ? (
              <>
                <p>
                  You moved from group <strong>{detail.currentGroupNumber}</strong> into group{' '}
                  <strong>{detail.movedToGroup}</strong>.
                </p>
                <h4>Group {detail.movedToGroup} schedule</h4>
                <GroupSchedule courses={detail.desiredGroups[0]?.schedule} />
              </>
            ) : (
              <>
                <h4>Your snapshot (auto-populated)</h4>
                <GroupSchedule courses={detail.currentSchedule} />
                <h4>Desired groups</h4>
                {detail.desiredGroups.map((group) => (
                  <div key={group.groupNumber} className="sw-desired">
                    <p>
                      <strong>Group {group.groupNumber}</strong>
                    </p>
                    {group.schedule ? (
                      <GroupSchedule courses={group.schedule} />
                    ) : (
                      <p className="muted">This group is no longer published.</p>
                    )}
                  </div>
                ))}
              </>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}

export default function SwapRequests() {
  const [tab, setTab] = useState('open');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [myRequests, setMyRequests] = useState([]);
  const [requestsLoading, setRequestsLoading] = useState(true);
  const [confirmWithdraw, setConfirmWithdraw] = useState(null);
  const [working, setWorking] = useState(false);

  const refreshRequests = useCallback(() => {
    setRequestsLoading(true);
    return listMySwapRequests()
      .then((res) => {
        if (res?.success) setMyRequests(res.data || []);
      })
      .catch((err) => setError(apiErrorMessage(err, 'Could not load your swap requests.')))
      .finally(() => setRequestsLoading(false));
  }, []);

  useEffect(() => {
    refreshRequests();
  }, [refreshRequests]);

  const handleWithdraw = async () => {
    if (!confirmWithdraw) return;
    setWorking(true);
    setError('');
    try {
      const res = await withdrawSwapRequest(confirmWithdraw.id);
      if (res?.success) {
        setNotice('Swap request withdrawn.');
        setConfirmWithdraw(null);
        refreshRequests();
      } else {
        setError(res?.message || 'Failed to withdraw the swap request.');
      }
    } catch (err) {
      setError(apiErrorMessage(err, 'Failed to withdraw the swap request.'));
      setConfirmWithdraw(null);
      refreshRequests();
    } finally {
      setWorking(false);
    }
  };

  const tabs = [
    { key: 'open', label: 'Open Swaps' },
    { key: 'mine', label: `My Requests${myRequests.length ? ` (${myRequests.length})` : ''}` },
  ];

  return (
    <main className="page sw-page">
      <PageHero
        iconPath="/swap-groups"
        title="Swap Requests"
        subtitle="Complete an open whole-schedule swap that matches your group and courses, or follow your own requests."
      />

      {notice && <div className="sw-notice sw-notice-ok">{notice}</div>}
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
              setNotice('');
              setError('');
            }}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === 'open' && (
        <OpenSwapsTab
          onError={setError}
          onChanged={(message) => {
            setNotice(message);
            refreshRequests();
          }}
        />
      )}
      {tab === 'mine' && (
        <MyRequestsTab
          requests={myRequests}
          loading={requestsLoading}
          onWithdraw={(request) => {
            setNotice('');
            setError('');
            setConfirmWithdraw(request);
          }}
        />
      )}

      <Modal
        isOpen={Boolean(confirmWithdraw)}
        onClose={() => setConfirmWithdraw(null)}
        title="Withdraw this swap request?"
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={() => setConfirmWithdraw(null)}>
              Keep request
            </button>
            <button type="button" className="btn-danger" disabled={working} onClick={handleWithdraw}>
              {working ? 'Withdrawing…' : 'Withdraw request'}
            </button>
          </>
        }
      >
        <p>
          The request for group <strong>{confirmWithdraw?.currentGroupNumber}</strong> →{' '}
          {confirmWithdraw?.desiredGroups.map((g) => g.groupNumber).join(', ')} will no longer be visible
          to other students. Withdrawn requests cannot be reopened.
        </p>
      </Modal>
    </main>
  );
}
