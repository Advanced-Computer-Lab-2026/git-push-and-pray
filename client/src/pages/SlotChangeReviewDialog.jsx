import { useEffect, useState } from 'react';
import Badge from '../components/common/Badge';
import LoadingState from '../components/common/LoadingState';
import Modal from '../components/common/Modal';
import { SLOT_CHANGE_NOTE_MAX_LENGTH } from '../constants/slotChange';
import {
  decideStaffSlotChangeRequest, reviewStaffSlotChangeRequest,
} from '../services/slotChangeService';
import { formatDateTime, slotText, STATUS_BADGE, TYPE_LABEL, SlotChangeResponse } from './SlotChangeTable';

const getError = (error, fallback) => error?.response?.data?.message || error?.message || fallback;

export default function SlotChangeReviewDialog({ request, onClose, onDecision }) {
  const [detail, setDetail] = useState(null);
  const [refresh, setRefresh] = useState(0);
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState('');
  const [decisionError, setDecisionError] = useState('');
  const [replacement, setReplacement] = useState('');
  const [note, setNote] = useState('');

  useEffect(() => {
    let cancelled = false;
    reviewStaffSlotChangeRequest(request.id)
      .then(({ data }) => {
        if (!cancelled) setDetail(data);
      })
      .catch((error) => {
        if (!cancelled) setLoadError(getError(error, 'Could not open this request.'));
      });
    return () => { cancelled = true; };
  }, [request.id, refresh]);

  const current = detail || request;
  const pending = detail?.status === 'Pending';
  const canApprove = pending && detail.alternatives.some((slot) =>
    slot.id === replacement && slot.remaining > 0 && slot.clashes.length === 0);

  const reload = () => {
    setDetail(null);
    setLoadError('');
    setRefresh((value) => value + 1);
  };

  const decide = async (decision) => {
    setSaving(decision);
    setDecisionError('');
    try {
      const { data } = await decideStaffSlotChangeRequest(request.id, {
        decision, note, ...(decision === 'Approved' ? { replacementId: replacement } : {}),
      });
      onDecision(data);
    } catch (error) {
      setDecisionError(getError(error, 'Could not save the decision.'));
      if (error?.response?.status === 409) reload();
    } finally {
      setSaving('');
    }
  };

  const actions = pending ? (
    <>
      <button type="button" className="btn-secondary" disabled={Boolean(saving)}
        onClick={() => decide('Rejected')}>{saving === 'Rejected' ? 'Rejecting…' : 'Reject'}</button>
      <button type="button" className="btn-primary" disabled={Boolean(saving) || !canApprove}
        onClick={() => decide('Approved')}>{saving === 'Approved' ? 'Approving…' : 'Approve replacement'}</button>
    </>
  ) : <button type="button" className="btn-secondary" onClick={onClose}>Close</button>;

  return (
    <Modal isOpen title="Slot-change request" className="sc-review-dialog"
      onClose={() => { if (!saving) onClose(); }} footer={actions}>
      <div className="sc-review" aria-busy={(!detail && !loadError) || Boolean(saving)}>
        <div className="sc-review-heading">
          <div>
            <h3>{request.student?.fullName || 'Advising student'}</h3>
            <p>{[request.student?.studentId, request.student?.advisorName].filter(Boolean).join(' · ')}</p>
          </div>
          <Badge variant={STATUS_BADGE[current.status] || 'core'}>{current.status}</Badge>
        </div>
        <dl className="sc-review-fields">
          <div>
            <dt>Course</dt>
            <dd>{[current.courseCode, current.courseName].filter(Boolean).join(' · ')}</dd>
          </div>
          <div>
            <dt>Submitted</dt>
            <dd>{formatDateTime(current.submittedAt)}</dd>
          </div>
          <div>
            <dt>Current {TYPE_LABEL[current.componentType]?.toLowerCase() ?? 'slot'}</dt>
            <dd>{current.currentSlot?.groupNumber && `Group ${current.currentSlot.groupNumber} · `}{slotText(current.currentSlot)}</dd>
          </div>
          {current.preferenceNote && <div><dt>Student preference</dt><dd>{current.preferenceNote}</dd></div>}
        </dl>

        {decisionError && <p className="sc-notice sc-notice-error" role="alert">{decisionError}</p>}
        {loadError ? (
          <div className="sc-review-error">
            <p className="sc-notice sc-notice-error" role="alert">{loadError}</p>
            <button type="button" className="btn-secondary" onClick={reload}>Try again</button>
          </div>
        ) : !detail ? (
          <LoadingState compact label="Loading request" />
        ) : pending ? (
          <>
            <fieldset className="sc-replacements">
              <legend>Replacement slots</legend>
              {detail.replacementIssue ? <p className="sc-empty">{detail.replacementIssue}</p> : (
                detail.alternatives.length ? detail.alternatives.map((slot) => (
                  <label key={slot.id} className="sc-replacement">
                    <input type="radio" name="replacement-slot" value={slot.id} checked={replacement === slot.id}
                      disabled={Boolean(saving) || slot.remaining === 0 || slot.clashes.length > 0}
                      onChange={() => setReplacement(slot.id)} />
                    <span>
                      <strong>Group {slot.groupNumber}</strong>
                      <span className="sc-cell-sub">{slotText(slot)}</span>
                      {slot.clashes.length > 0 && (
                        <span className="sc-cell-sub sc-slot-clash">
                          Clashes with {slot.clashes.map((other) => `${other.code} (${slotText(other)})`).join(', ')}
                        </span>
                      )}
                    </span>
                    <span className="sc-seat-count">{slot.remaining === 0 ? 'Full' : `${slot.remaining} seats left`}</span>
                  </label>
                )) : <p className="sc-empty">No other slots are offered for this component.</p>
              )}
            </fieldset>
            <div className="filter-field">
              <label htmlFor="slot-change-response-note">Response note (optional)</label>
              <textarea id="slot-change-response-note" value={note} rows={2} maxLength={SLOT_CHANGE_NOTE_MAX_LENGTH}
                disabled={Boolean(saving)} onChange={(event) => setNote(event.target.value)} />
            </div>
          </>
        ) : current.response ? (
          <section><h3>Response</h3><SlotChangeResponse response={current.response} /></section>
        ) : null}
      </div>
    </Modal>
  );
}
