import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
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
import {
  STATUS_BADGE, TYPE_LABEL, SlotChangeCell, SlotChangeNote, SlotChangeResponse, SlotChangeTable, formatDateTime, slotText,
} from './SlotChangeTable';
import './SlotChangeRequests.css';

// Requirements 40-42 (advising students): request a change to one assigned
// lecture/tutorial/lab slot while the completed schedule is Ready for Student Review
// and before the advising deadline, follow the request's status and the
// Advisor/Coordinator response, and withdraw pending requests.

const apiErrorMessage = (error, fallback) =>
  error?.response?.data?.message || error?.message || fallback;

const ASSIGNED_COLUMNS = ['Course', 'Assigned slot', 'Instructor', 'Action'];
const REQUEST_COLUMNS = ['Course', 'Current slot', 'Status', 'Submitted', 'Preference note', 'Response', 'Action'];

export default function SlotChangeRequests() {
  const [searchParams] = useSearchParams();
  const linkedId = searchParams.get('requestId');
  const linkedRow = useRef(null);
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
  const hasLinkedRequest = requests.some((request) => request.id === linkedId);

  useEffect(() => {
    if (hasLinkedRequest) linkedRow.current?.focus();
  }, [linkedId, hasLinkedRequest]);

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
        subtitle="Request a change to an assigned lecture, tutorial or lab."
      />

      {notice && <div className="sc-notice sc-notice-ok" role="status">{notice}</div>}
      {error && !target && !confirmWithdraw && (
        <div className="sc-notice sc-notice-error" role="alert">
          {error}
        </div>
      )}

      {!canRequest && (
        <div className="sc-notice sc-notice-info">
          <strong>{weekly?.schedule?.status ?? 'No schedule yet'}</strong>
          <span>You can request a change while your schedule is Ready for Student Review and before the advising deadline.</span>
        </div>
      )}

      {canRequest && (
        <section className="sc-list" aria-labelledby="sc-assigned-title">
          <div className="sc-list-head">
            <h2 id="sc-assigned-title">Request a change</h2>
            <Badge variant="upcoming">Open for requests</Badge>
          </div>
          {assignedSlots.length === 0 ? (
            <p className="sc-empty">No sessions found in your schedule.</p>
          ) : (
            <SlotChangeTable labelledBy="sc-assigned-title" columns={ASSIGNED_COLUMNS}>
              {assignedSlots.map((slot) => (
                <tr key={slot.key} role="row">
                  <SlotChangeCell label="Course">
                    <strong>{slot.courseCode}</strong>
                    <span className="sc-cell-sub">{slot.courseName}</span>
                  </SlotChangeCell>
                  <SlotChangeCell label="Assigned slot">
                    <strong>{TYPE_LABEL[slot.type] ?? slot.type}</strong>
                    <span className="sc-cell-sub">{slotText(slot)}</span>
                  </SlotChangeCell>
                  <SlotChangeCell label="Instructor">
                    {slot.instructor || 'Instructor TBA'}
                    {slot.groupNumber && <span className="sc-cell-sub">Group {slot.groupNumber}</span>}
                  </SlotChangeCell>
                  <SlotChangeCell className="sc-action-cell">
                    <button type="button" className="btn-sm btn-secondary" onClick={() => openRequestModal(slot)}>
                      Request change
                    </button>
                  </SlotChangeCell>
                </tr>
              ))}
            </SlotChangeTable>
          )}
        </section>
      )}

      <section className="sc-list" aria-labelledby="sc-requests-title">
        <div className="sc-list-head">
          <h2 id="sc-requests-title">My requests</h2>
        </div>
        {requests.length === 0 ? (
          <p className="sc-empty">You haven’t submitted any slot-change requests yet.</p>
        ) : (
          <SlotChangeTable labelledBy="sc-requests-title" columns={REQUEST_COLUMNS}>
            {requests.map((request) => (
              <tr key={request.id} role="row" ref={request.id === linkedId ? linkedRow : null}
                tabIndex={request.id === linkedId ? -1 : undefined}
                className={request.id === linkedId ? 'sc-linked-request' : undefined}>
                <SlotChangeCell label="Course">
                  <strong>{request.courseCode}</strong>
                  <span className="sc-cell-sub">{request.courseName}</span>
                </SlotChangeCell>
                <SlotChangeCell label="Current slot">
                  <strong>{TYPE_LABEL[request.componentType] ?? request.componentType}</strong>
                  <span className="sc-cell-sub">{slotText(request.currentSlot)}</span>
                </SlotChangeCell>
                <SlotChangeCell label="Status">
                  <Badge variant={STATUS_BADGE[request.status] || 'core'}>{request.status}</Badge>
                </SlotChangeCell>
                <SlotChangeCell label="Submitted" className="sc-time-cell">
                  {formatDateTime(request.submittedAt)}
                </SlotChangeCell>
                <SlotChangeCell label="Preference note" className={request.preferenceNote ? 'sc-detail-cell' : 'sc-empty-cell'}>
                  <SlotChangeNote note={request.preferenceNote} />
                </SlotChangeCell>
                <SlotChangeCell label="Response" className={request.response ? 'sc-detail-cell' : 'sc-empty-cell'}>
                  <SlotChangeResponse response={request.response} />
                </SlotChangeCell>
                <SlotChangeCell className="sc-action-cell">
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
                </SlotChangeCell>
              </tr>
            ))}
          </SlotChangeTable>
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
            <button type="submit" className="btn-primary" form="sc-request-form" disabled={submitting}>
              {submitting ? 'Submitting…' : 'Submit request'}
            </button>
          </>
        }
      >
        {target && (
          <form id="sc-request-form" className="sc-modal-body" onSubmit={(event) => {
            event.preventDefault();
            if (!submitting) handleCreate();
          }}>
            <div className="sc-current-slot">
              <span className="sc-cell-sub">Current slot</span>
              <strong>{slotText(target)}</strong>
            </div>
            {error && <div className="sc-notice sc-notice-error" role="alert">{error}</div>}
            <div className="form-group">
              <label htmlFor="sc-note">Preference note (optional)</label>
              <textarea
                id="sc-note"
                className="form-control"
                rows={3}
                maxLength={SLOT_CHANGE_NOTE_MAX_LENGTH}
                placeholder="For example, prefer group 4 or avoid Thursdays"
                aria-describedby="sc-note-length"
                value={note}
                onChange={(event) => setNote(event.target.value)}
              />
              <small className="sc-note-length" id="sc-note-length">{note.length}/{SLOT_CHANGE_NOTE_MAX_LENGTH}</small>
            </div>
          </form>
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
        <div className="sc-modal-body">
          <p>Withdraw the change request for <strong>{confirmWithdraw?.courseCode}</strong>{' '}
            ({TYPE_LABEL[confirmWithdraw?.componentType] ?? confirmWithdraw?.componentType})? Staff will no longer be able to respond.
          </p>
          {error && <div className="sc-notice sc-notice-error" role="alert">{error}</div>}
        </div>
      </Modal>
    </main>
  );
}
