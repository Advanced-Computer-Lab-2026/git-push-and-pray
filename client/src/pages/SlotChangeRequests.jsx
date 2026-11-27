import { useCallback, useEffect, useMemo, useState } from 'react';
import Badge from '../components/common/Badge';
import Modal from '../components/common/Modal';
import PageHero from '../components/common/PageHero';
import LoadingState from '../components/common/LoadingState';
import { getMyWeeklySchedule } from '../services/weeklyScheduleService';
import {
  createSlotChangeRequest,
  listMySlotChangeRequests,
  withdrawSlotChangeRequest,
} from '../services/slotChangeService';
import { SLOT_CHANGE_NOTE_MAX_LENGTH } from '../constants/slotChange';
import './SlotChangeRequests.css';

// Requirements 40-42 (advising students): request a change to one assigned
// lecture/tutorial/lab slot while the completed schedule is Ready for Student Review
// and before the advising deadline, follow the request's status and the
// Advisor/Coordinator response, and withdraw pending requests.

const STATUS_BADGE = {
  Pending: 'upcoming',
  Approved: 'active',
  Rejected: 'elective',
  Withdrawn: 'core',
};

const TYPE_LABEL = { lecture: 'Lecture', tutorial: 'Tutorial', lab: 'Lab' };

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

const slotText = (slot) =>
  slot ? `${slot.day} ${slot.startTime}–${slot.endTime}${slot.room ? ` · ${slot.room}` : ''}` : '—';

export default function SlotChangeRequests() {
  const [weekly, setWeekly] = useState(null);
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [target, setTarget] = useState(null);
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [confirmWithdraw, setConfirmWithdraw] = useState(null);
  const [working, setWorking] = useState(false);

  const refreshRequests = useCallback(
    () =>
      listMySlotChangeRequests()
        .then((res) => {
          if (res?.success) setRequests(res.data || []);
        })
        .catch((err) => setError(apiErrorMessage(err, 'Could not load your slot-change requests.'))),
    [],
  );

  useEffect(() => {
    let cancelled = false;
    Promise.all([getMyWeeklySchedule(), listMySlotChangeRequests()])
      .then(([weeklyData, requestsRes]) => {
        if (cancelled) return;
        setWeekly(weeklyData ?? null);
        if (requestsRes?.success) setRequests(requestsRes.data || []);
      })
      .catch((err) => {
        if (!cancelled) setError(apiErrorMessage(err, 'Unable to load your schedule.'));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const canRequest = weekly?.schedule?.status === 'Ready for Student Review';

  const assignedSlots = useMemo(() => {
    const days = Array.isArray(weekly?.schedule?.week) ? weekly.schedule.week : [];
    return days.flatMap((day) =>
      (day.sessions || []).map((session) => ({
        key: `${session.courseCode}-${session.type}-${day.day}-${session.startTime}`,
        day: day.day,
        ...session,
      })),
    );
  }, [weekly]);

  const openRequestModal = (slot) => {
    setNote('');
    setError('');
    setNotice('');
    setTarget(slot);
  };

  const handleCreate = async () => {
    if (!target) return;
    setSubmitting(true);
    setError('');
    try {
      const res = await createSlotChangeRequest({
        courseCode: target.courseCode,
        componentType: target.type,
        currentSlot: { day: target.day, startTime: target.startTime, endTime: target.endTime },
        preferenceNote: note.trim() || undefined,
      });
      if (res?.success) {
        setNotice(
          `Change requested for your ${target.type} of ${target.courseCode}. Your advisor and the coordinator can now review it.`,
        );
        setTarget(null);
        refreshRequests();
      } else {
        setError(res?.message || 'Failed to submit the request.');
      }
    } catch (err) {
      setError(apiErrorMessage(err, 'Failed to submit the request.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleWithdraw = async () => {
    if (!confirmWithdraw) return;
    setWorking(true);
    setError('');
    try {
      const res = await withdrawSlotChangeRequest(confirmWithdraw.id);
      if (res?.success) {
        setNotice('Slot-change request withdrawn.');
        setConfirmWithdraw(null);
        refreshRequests();
      } else {
        setError(res?.message || 'Failed to withdraw the request.');
      }
    } catch (err) {
      setError(apiErrorMessage(err, 'Failed to withdraw the request.'));
      setConfirmWithdraw(null);
      refreshRequests();
    } finally {
      setWorking(false);
    }
  };

  if (loading) return <LoadingState className="sc-loading" label="Loading your schedule" />;

  return (
    <main className="page sc-page">
      <PageHero
        title="Slot-Change Requests"
        subtitle="Ask your Advisor or the Coordinator to change one assigned lecture, tutorial or lab slot. You cannot move the slot yourself."
      />

      {notice && <div className="sc-notice sc-notice-ok">{notice}</div>}
      {error && (
        <div className="sc-notice sc-notice-error" role="alert">
          {error}
        </div>
      )}

      {!canRequest && (
        <div className="sc-notice sc-notice-info">
          Slot changes can only be requested while your completed schedule is{' '}
          <strong>Ready for Student Review</strong> and before the advising deadline. Current status:{' '}
          <strong>{weekly?.schedule?.status ?? 'No schedule yet'}</strong>.
        </div>
      )}

      {canRequest && (
        <section className="sc-card">
          <div className="sc-card-head">
            <div>
              <p className="eyebrow">Your assigned slots</p>
              <h2>Request a change</h2>
            </div>
            <Badge variant="upcoming">Open for requests</Badge>
          </div>
          {assignedSlots.length === 0 ? (
            <p className="muted">No sessions found in your schedule.</p>
          ) : (
            <div className="sc-slot-grid">
              {assignedSlots.map((slot) => (
                <article key={slot.key} className="sc-slot">
                  <header>
                    <strong>{slot.courseCode}</strong>
                    <span className="sc-slot-type">{TYPE_LABEL[slot.type] ?? slot.type}</span>
                  </header>
                  <p className="sc-slot-when">{slotText(slot)}</p>
                  <p className="muted sc-slot-meta">
                    {slot.instructor || 'Instructor TBA'}
                    {slot.groupNumber ? ` · Group ${slot.groupNumber}` : ''}
                  </p>
                  <button type="button" className="btn-sm btn-secondary" onClick={() => openRequestModal(slot)}>
                    Request change
                  </button>
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      <section className="sc-card">
        <div className="sc-card-head">
          <div>
            <p className="eyebrow">Status and responses</p>
            <h2>My requests</h2>
          </div>
        </div>
        {requests.length === 0 ? (
          <p className="muted">You have not submitted any slot-change request yet.</p>
        ) : (
          <div className="sc-table-wrap">
            <table className="sc-table">
              <thead>
                <tr>
                  <th>Submitted</th>
                  <th>Course</th>
                  <th>Component</th>
                  <th>Current slot</th>
                  <th>Preference note</th>
                  <th>Status</th>
                  <th>Response</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {requests.map((request) => (
                  <tr key={request.id}>
                    <td>{formatDateTime(request.submittedAt)}</td>
                    <td>
                      <strong>{request.courseCode}</strong>
                      <span className="sc-cell-sub">{request.courseName}</span>
                    </td>
                    <td className="sc-capitalize">{request.componentType}</td>
                    <td>{slotText(request.currentSlot)}</td>
                    <td className="sc-note-cell">{request.preferenceNote || '—'}</td>
                    <td>
                      <Badge variant={STATUS_BADGE[request.status] || 'core'}>{request.status}</Badge>
                    </td>
                    <td className="sc-note-cell">
                      {request.response ? (
                        <>
                          {request.response.approvedSlot && (
                            <span>
                              New slot: <strong>{slotText(request.response.approvedSlot)}</strong>
                            </span>
                          )}
                          {request.response.note && <span>{request.response.note}</span>}
                          <span className="sc-cell-sub">
                            {request.response.respondedBy?.fullName || 'Staff'} ·{' '}
                            {formatDateTime(request.response.respondedAt)}
                          </span>
                        </>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="sc-actions-cell">
                      {request.status === 'Pending' && (
                        <button
                          type="button"
                          className="btn-sm btn-danger"
                          onClick={() => {
                            setError('');
                            setNotice('');
                            setConfirmWithdraw(request);
                          }}
                        >
                          Withdraw
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <Modal
        isOpen={Boolean(target)}
        onClose={() => setTarget(null)}
        title={`Change request · ${target?.courseCode ?? ''} ${target ? TYPE_LABEL[target.type] ?? target.type : ''}`}
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={() => setTarget(null)}>
              Cancel
            </button>
            <button type="button" className="btn-primary" disabled={submitting} onClick={handleCreate}>
              {submitting ? 'Submitting…' : 'Submit request'}
            </button>
          </>
        }
      >
        {target && (
          <div className="sc-modal-body">
            <p className="muted">
              Your current slot — <strong>{target.day} {target.startTime}–{target.endTime}</strong>
              {target.room ? ` · ${target.room}` : ''}. The schedule itself stays unchanged until your
              Advisor or the Coordinator answers.
            </p>
            <div className="form-group">
              <label htmlFor="sc-note">Preference note (optional)</label>
              <textarea
                id="sc-note"
                className="form-control"
                rows={3}
                maxLength={SLOT_CHANGE_NOTE_MAX_LENGTH}
                placeholder="e.g. preferred group 4, or avoid Thursdays"
                value={note}
                onChange={(event) => setNote(event.target.value)}
              />
              <small className="muted">
                {note.length}/{SLOT_CHANGE_NOTE_MAX_LENGTH} — you may mention a preferred group or day.
              </small>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        isOpen={Boolean(confirmWithdraw)}
        onClose={() => setConfirmWithdraw(null)}
        title="Withdraw this request?"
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
          Only pending requests can be withdrawn. This one ({confirmWithdraw?.courseCode} ·{' '}
          {confirmWithdraw?.componentType}) will be marked <strong>Withdrawn</strong> and can no longer be
          answered.
        </p>
      </Modal>
    </main>
  );
}
