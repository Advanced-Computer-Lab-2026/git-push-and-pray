import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import ConfirmDialog from '../components/common/ConfirmDialog';
import StatusChip from '../components/common/StatusChip';
import { ErrorState, LoadingSkeleton } from '../components/common/States';
import { useToast } from '../components/common/Toast';
import {
  getScheduleValidation,
  markScheduleReady,
  processSchedule,
  reopenSchedule,
} from '../services/scheduleWorkflowService';
import './SlotManagement.css';
import './ScheduleValidation.css';

// Reqs 79-82: validate a draft schedule and move it through Draft -> Ready for Student Review -> Processed (-> reopen).
const STEPS = [
  { key: 'draft', label: 'Draft' },
  { key: 'ready_for_student_review', label: 'Ready for Review' },
  { key: 'processed', label: 'Processed' },
];
const STATUS_LABELS = {
  draft: 'Draft',
  ready_for_student_review: 'Ready for Student Review',
  processed: 'Processed',
};
const REASON_MAX = 500;
// Issue types the advisor can resolve on the slot page.
const FIXABLE = new Set(['missing_slots', 'clash', 'capacity']);

const errorMessage = (error) =>
  error.response?.data?.message || error.message || 'Something went wrong. Please try again.';

const slotText = (slot) => `${slot.type} G${slot.groupNumber}, ${slot.day} ${slot.startTime}-${slot.endTime}`;

function Stepper({ status }) {
  const current = STEPS.findIndex((step) => step.key === status);
  return (
    <ol className="wf-stepper" aria-label="Schedule progress">
      {STEPS.map((step, index) => {
        const finished = status === 'processed' && index === STEPS.length - 1;
        const state = index < current || finished ? 'done' : index === current ? 'current' : 'todo';
        return (
          <li key={step.key} className={`wf-step is-${state}`} aria-current={state === 'current' ? 'step' : undefined}>
            <span className="wf-step-dot" aria-hidden="true">{state === 'done' ? '✓' : index + 1}</span>
            <span className="wf-step-label">{step.label}</span>
            {state === 'done' && <span className="visually-hidden"> (done)</span>}
          </li>
        );
      })}
    </ol>
  );
}

export default function ScheduleValidation() {
  const { studentId } = useParams();
  const navigate = useNavigate();
  const { notify } = useToast();
  const [view, setView] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [dialog, setDialog] = useState(null); // 'process' | 'reopen'
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await getScheduleValidation(studentId);
      setView(response.data);
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, [studentId]);

  useEffect(() => {
    load();
  }, [load]);

  // Every action returns the refreshed view; a refused transition (409) still carries the current issues.
  const run = async (request, successMessage) => {
    setBusy(true);
    setError('');
    try {
      const response = await request();
      setView(response.data);
      notify(successMessage);
      setDialog(null);
      return true;
    } catch (requestError) {
      const fresh = requestError.response?.data?.data;
      if (fresh?.validation) setView(fresh);
      setError(errorMessage(requestError));
      setDialog(null);
      return false;
    } finally {
      setBusy(false);
    }
  };

  // The reason is typed inline; the dialog only confirms the irreversible step.
  const askReopen = () => {
    if (!reason.trim()) {
      setReasonError('A reason is required to reopen a processed schedule.');
      return;
    }
    setReasonError('');
    setDialog('reopen');
  };

  const submitReopen = async () => {
    const done = await run(
      () => reopenSchedule(studentId, reason.trim()),
      'Schedule reopened. It is hidden from the student until it is marked ready again.',
    );
    if (done) setReason('');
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
  const hint = status === 'draft' ? readyHint : status === 'ready_for_student_review' ? processHint : reopenHint;
  const blockingCount = validation?.groups.reduce((sum, group) => sum + group.issues.filter((issue) => issue.blocking).length, 0) ?? 0;
  const warningCount = validation?.groups.reduce((sum, group) => sum + group.issues.filter((issue) => !issue.blocking).length, 0) ?? 0;

  return (
    <div className="validation-page">
      <button type="button" className="slot-back" onClick={() => navigate(-1)}>
        ← Back
      </button>

      <header className="page-header-container">
        <div className="page-title-group">
          <h1>Schedule Validation</h1>
          <p className="page-subtitle">
            {view ? `Draft schedule of ${view.student.fullName}` : 'Check a draft schedule and move it through its statuses.'}
          </p>
        </div>
        {view && (
          <Link to={`/slot-management/${studentId}`} className="btn-secondary">
            Manage slots
          </Link>
        )}
      </header>

      {loading && !view && <LoadingSkeleton lines={5} label="Loading validation" />}
      {error && <p role="alert" className="slot-feedback is-error">{error}</p>}
      {!view && !loading && error && <ErrorState title="Validation unavailable" message="The schedule could not be loaded." onRetry={load} />}

      {view && (
        <>
          <section className="wf-status" aria-labelledby="validation-status-title" aria-busy={busy || loading}>
            <div className="wf-status-head">
              <h2 id="validation-status-title">Status</h2>
              <StatusChip tone={status === 'processed' ? 'success' : status === 'draft' ? 'warning' : 'info'}>
                {STATUS_LABELS[status] ?? status}
              </StatusChip>
            </div>
            <Stepper status={status} />
            <p className="wf-meta">
              {validation.totalCreditHours} credit hours (allowed {validation.creditLimits.min}-{validation.creditLimits.max})
              {status === 'draft' && view.schedule.reopenReason && <> · Reopened: {view.schedule.reopenReason}</>}
            </p>
          </section>

          {!validation.hasIssues && (
            <p role="status" className="wf-valid">
              <span className="wf-valid-icon" aria-hidden="true">✓</span>
              No issues found. The schedule is valid.
            </p>
          )}

          {validation.hasIssues && (
            <section className="wf-issues" aria-labelledby="validation-issues-title">
              <div className="wf-issues-head">
                <h2 id="validation-issues-title">Validation</h2>
                {blockingCount > 0 && <StatusChip tone="error">{blockingCount} blocking</StatusChip>}
                {warningCount > 0 && <StatusChip tone="warning">{warningCount} warning{warningCount === 1 ? '' : 's'}</StatusChip>}
              </div>
              {validation.groups.map((group) => {
                const blocking = group.issues.filter((issue) => issue.blocking).length;
                return (
                  <details key={group.type} className="wf-group" open={blocking > 0}>
                    <summary>
                      <span className="wf-group-title">{group.label}</span>
                      <span className="wf-group-count">{group.issues.length}</span>
                      {blocking > 0 && <StatusChip tone="error">{blocking} blocking</StatusChip>}
                    </summary>
                    <ul className="validation-issues">
                      {group.issues.map((issue, index) => (
                        <li key={`${group.type}-${index}`} className={`validation-issue${issue.blocking ? ' is-blocking' : ''}`}>
                          <StatusChip tone={issue.blocking ? 'error' : 'warning'}>{issue.blocking ? 'Blocking' : 'Warning'}</StatusChip>
                          <span className="validation-issue-text">
                            {issue.message}
                            {(issue.courseCode || issue.slot) && (
                              <span className="validation-issue-meta">
                                {[issue.courseCode, issue.slot && slotText(issue.slot)].filter(Boolean).join(' · ')}
                              </span>
                            )}
                          </span>
                          {FIXABLE.has(group.type) && issue.offeringId && (
                            <Link
                              className="btn-ghost btn-sm"
                              to={`/slot-management/${studentId}?course=${encodeURIComponent(issue.offeringId)}`}
                              aria-label={`Fix: ${issue.courseCode || 'course'} slots`}
                            >
                              Fix
                            </Link>
                          )}
                        </li>
                      ))}
                    </ul>
                  </details>
                );
              })}
            </section>
          )}

          <section className="wf-requests" aria-labelledby="validation-requests-title">
            <h2 id="validation-requests-title">Pending requests</h2>
            {requests.checks.length === 0 ? (
              <p className="slot-muted">No pending slot-change request or unresolved extra-hours choice.</p>
            ) : (
              <ul className="validation-issues">
                {requests.checks.map((check) => (
                  <li key={`${check.source}-${check.kind}`} className="validation-issue is-blocking">
                    <StatusChip tone="error">Blocks processing</StatusChip>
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

          {/* The next step is always one tap away: sticky at the bottom of the viewport. */}
          <div className="wf-bar" role="region" aria-label="Next step">
            {status === 'processed' && (
              <div className="wf-reason">
                <label htmlFor="reopen-reason">Reason for reopening (required)</label>
                <textarea
                  id="reopen-reason"
                  className="form-control"
                  rows={2}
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
            )}
            <div className="wf-bar-actions">
              {hint && <p className="validation-hint">{hint}</p>}
              <button type="button" className="btn-secondary" disabled={busy || loading} onClick={load}>
                Re-validate
              </button>
              {status === 'draft' && (
                <button
                  type="button"
                  className="btn-primary"
                  disabled={busy || Boolean(readyHint)}
                  onClick={() => run(() => markScheduleReady(studentId), 'Schedule marked ready for student review.')}
                >
                  Mark Ready for Student Review
                </button>
              )}
              {status === 'ready_for_student_review' && (
                <button type="button" className="btn-primary" disabled={busy || Boolean(processHint)} onClick={() => setDialog('process')}>
                  Process
                </button>
              )}
              {status === 'processed' && (
                <button type="button" className="btn-danger" disabled={busy} onClick={askReopen}>
                  Reopen
                </button>
              )}
            </div>
          </div>
        </>
      )}

      <ConfirmDialog
        isOpen={dialog === 'process'}
        onCancel={() => !busy && setDialog(null)}
        onConfirm={() => run(() => processSchedule(studentId), 'Schedule processed.')}
        loading={busy}
        destructive={false}
        title="Process schedule?"
        confirmLabel="Confirm process"
        message={`Process ${view?.student.fullName}'s schedule? The student will only be able to view it, and new slot-change requests will no longer be accepted.`}
      />

      <ConfirmDialog
        isOpen={dialog === 'reopen'}
        onCancel={() => !busy && setDialog(null)}
        onConfirm={submitReopen}
        loading={busy}
        title="Reopen schedule?"
        confirmLabel="Confirm reopen"
        message="Reopening returns the schedule to Draft and hides it from the student until it is completed, validated and marked ready again."
      />
    </div>
  );
}
