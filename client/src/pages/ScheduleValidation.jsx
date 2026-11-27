import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import Badge from '../components/common/Badge';
import Modal from '../components/common/Modal';
import {
  getScheduleValidation,
  markScheduleReady,
  processSchedule,
  reopenSchedule,
} from '../services/scheduleWorkflowService';
import './SlotManagement.css';
import './ScheduleValidation.css';
import LoadingState from '../components/common/LoadingState';
import PageHero from '../components/common/PageHero';

// Reqs 79-82: validate a draft schedule and move it through Draft -> Ready for Student Review -> Processed (-> reopen).
const STATUS_LABELS = {
  draft: 'Draft',
  ready_for_student_review: 'Ready for Student Review',
  processed: 'Processed',
};
const REASON_MAX = 500;

const errorMessage = (error) =>
  error.response?.data?.message || error.message || 'Something went wrong. Please try again.';

const slotText = (slot) => `${slot.type} G${slot.groupNumber}, ${slot.day} ${slot.startTime}–${slot.endTime}`;

export default function ScheduleValidation() {
  const { studentId } = useParams();
  const [params] = useSearchParams();
  const termId = params.get('termId');
  const termArgs = termId ? [termId] : [];
  const termSearch = termId ? '?' + params.toString() : '';
  const navigate = useNavigate();
  const [view, setView] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [dialog, setDialog] = useState(null); // 'process' | 'reopen'
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = termId ? await getScheduleValidation(studentId, termId) : await getScheduleValidation(studentId);
      setView(response.data);
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, [studentId, termId]);

  useEffect(() => {
    load();
  }, [load]);

  // Every action returns the refreshed view; a refused transition (409) still carries the current issues.
  const run = async (request, successMessage) => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const response = await request();
      setView(response.data);
      setNotice(successMessage);
      setDialog(null);
    } catch (requestError) {
      const fresh = requestError.response?.data?.data;
      if (fresh?.validation) setView(fresh);
      setError(errorMessage(requestError));
      setDialog(null);
    } finally {
      setBusy(false);
    }
  };

  const submitReopen = () => {
    const text = reason.trim();
    if (!text) {
      setReasonError('A reason is required to reopen a processed schedule.');
      return;
    }
    setReasonError('');
    run(() => reopenSchedule(studentId, text, ...termArgs), 'Schedule reopened. It is hidden from the student until it is marked ready again.')
      .then(() => setReason(''));
  };

  const status = view?.schedule.status;
  const validation = view?.validation;
  const requests = view?.requests;

  const readyHint =
    status !== 'draft'
      ? 'Only a draft schedule can be marked ready.'
      : !validation.valid
        ? 'Fix the blocking issues below first.'
        : '';
  const processHint =
    status !== 'ready_for_student_review'
      ? 'Only a schedule that is ready for student review can be processed.'
      : !validation.valid
        ? 'Fix the blocking issues below first.'
        : requests.blocked
          ? 'Resolve the pending requests below first.'
          : '';
  const reopenHint = status !== 'processed' ? 'Only a processed schedule can be reopened.' : '';

  return (
    <div className="validation-page">
      <button type="button" className="slot-back page-nav-control" onClick={() => navigate(-1)}>
        ← Back
      </button>

      <PageHero
        eyebrow="Scheduling"
        iconPath="/schedule-validation"
        title="Schedule Validation"
        subtitle={view ? `Draft schedule of ${view.student.fullName}` : 'Check a draft schedule and move it through its statuses.'}
        actions={view ? (
          <>
            <Link to={`/draft-courses/${studentId}${termSearch}`} className="btn-secondary">
              Draft courses
            </Link>
            <Link to={`/slot-management/${studentId}${termSearch}`} className="btn-secondary">
              Manage slots
            </Link>
          </>
        ) : null}
      />

      {loading && <LoadingState as="p" compact label="Loading validation" />}
      {error && <p role="alert" className="slot-feedback is-error">{error}</p>}
      {notice && <p role="status" className="slot-feedback is-success">{notice}</p>}

      {view && (
        <>
          <section className="slot-panel" aria-labelledby="validation-status-title" aria-busy={busy}>
            <h2 id="validation-status-title">Status</h2>
            <div className="validation-status">
              <Badge variant={status === 'processed' ? 'active' : status === 'draft' ? 'elective' : 'core'}>
                {STATUS_LABELS[status] ?? status}
              </Badge>
              {status === 'draft' && view.schedule.reopenReason && (
                <span>Reopened: {view.schedule.reopenReason}</span>
              )}
              <span className="slot-muted">
                {validation.totalCreditHours} credit hours (allowed {validation.creditLimits.min}–{validation.creditLimits.max})
              </span>
            </div>

            <div className="validation-actions">
              <button
                type="button"
                className="btn-primary"
                disabled={busy || Boolean(readyHint)}
                onClick={() => run(() => markScheduleReady(studentId, ...termArgs), 'Schedule marked ready for student review.')}
              >
                Mark Ready for Student Review
              </button>
              <button
                type="button"
                className="btn-primary"
                disabled={busy || Boolean(processHint)}
                onClick={() => setDialog('process')}
              >
                Process
              </button>
              <button
                type="button"
                className="btn-danger"
                disabled={busy || Boolean(reopenHint)}
                onClick={() => {
                  setReason('');
                  setReasonError('');
                  setDialog('reopen');
                }}
              >
                Reopen
              </button>
              <button type="button" className="btn-secondary" disabled={busy} onClick={load}>
                Re-validate
              </button>
            </div>
            {(readyHint || processHint || reopenHint) && (
              <p className="validation-hint">
                {status === 'draft' && readyHint}
                {status === 'ready_for_student_review' && processHint}
                {status === 'processed' && reopenHint}
              </p>
            )}
          </section>

          <section className="slot-panel" aria-labelledby="validation-issues-title">
            <h2 id="validation-issues-title">Validation</h2>
            {!validation.hasIssues && <p role="status" className="slot-feedback is-success">No issues found. The schedule is valid.</p>}
            {validation.groups.map((group) => (
              <div key={group.type} className="validation-group">
                <h3>{group.label} ({group.issues.length})</h3>
                <ul className="validation-issues">
                  {group.issues.map((issue, index) => (
                    <li key={`${group.type}-${index}`} className={`validation-issue${issue.blocking ? ' is-blocking' : ''}`}>
                      <Badge variant={issue.blocking ? 'elective' : 'core'}>{issue.blocking ? 'Blocking' : 'Warning'}</Badge>
                      <span className="validation-issue-text">
                        {issue.message}
                        {(issue.courseCode || issue.slot) && (
                          <span className="validation-issue-meta">
                            {[issue.courseCode, issue.slot && slotText(issue.slot)].filter(Boolean).join(' · ')}
                          </span>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </section>

          <section className="slot-panel" aria-labelledby="validation-requests-title">
            <h2 id="validation-requests-title">Pending requests</h2>
            {requests.checks.length === 0 ? (
              <p className="slot-muted">No pending slot-change request or unresolved extra-hours choice.</p>
            ) : (
              <ul className="validation-issues">
                {requests.checks.map((check) => (
                  <li key={`${check.source}-${check.kind}`} className="validation-issue is-blocking">
                    <Badge variant="elective">Blocks processing</Badge>
                    <span className="validation-issue-text">
                      {check.message}
                      <span className="validation-issue-meta">{check.source}</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {requests.note && <p className="validation-hint">{requests.note}</p>}
          </section>
        </>
      )}

      <Modal
        isOpen={dialog === 'process'}
        onClose={() => !busy && setDialog(null)}
        title="Process schedule?"
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={() => setDialog(null)} disabled={busy}>
              Cancel
            </button>
            <button
              type="button"
              className="btn-primary"
              disabled={busy}
              onClick={() => run(() => processSchedule(studentId, ...termArgs), 'Schedule processed.')}
            >
              {busy ? 'Working…' : 'Confirm process'}
            </button>
          </>
        }
      >
        <p>
          Process {view?.student.fullName}&apos;s schedule? The student will only be able to view it, and new slot-change
          requests will no longer be accepted.
        </p>
      </Modal>

      <Modal
        isOpen={dialog === 'reopen'}
        onClose={() => !busy && setDialog(null)}
        title="Reopen schedule?"
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={() => setDialog(null)} disabled={busy}>
              Cancel
            </button>
            <button type="button" className="btn-danger" disabled={busy} onClick={submitReopen}>
              {busy ? 'Working…' : 'Confirm reopen'}
            </button>
          </>
        }
      >
        <p>
          Reopening returns the schedule to Draft and hides it from the student until it is completed, validated and
          marked ready again.
        </p>
        <div className="form-group validation-reason">
          <label htmlFor="reopen-reason">Reason (required)</label>
          <textarea
            id="reopen-reason"
            className="form-control"
            value={reason}
            maxLength={REASON_MAX}
            required
            aria-required="true"
            aria-invalid={Boolean(reasonError)}
            aria-describedby={reasonError ? 'reopen-reason-error' : undefined}
            onChange={(event) => setReason(event.target.value)}
          />
          {reasonError && (
            <p id="reopen-reason-error" role="alert" className="validation-field-error">
              {reasonError}
            </p>
          )}
        </div>
      </Modal>
    </div>
  );
}
