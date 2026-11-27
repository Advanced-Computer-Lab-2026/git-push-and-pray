import { useCallback, useEffect, useState } from 'react';
import Badge from '../components/common/Badge';
import Modal from '../components/common/Modal';
import { approveExitExam, listAllExitExams, rejectExitExam } from '../services/graduationService';
import './CoordinatorExitExams.css';
import PageHero from '../components/common/PageHero';
import LoadingState from '../components/common/LoadingState';
import useLinkedRequest from '../hooks/useLinkedRequest';

// Requirement 109: the Coordinator approves or rejects exit-exam requests and
// always provides a response note. Approval lets an Advisor represent the
// course with an exit exam in the graduation plan; rejection means the course
// must be placed in a valid term before submission.
const STATUS_BADGE = { Pending: 'upcoming', Approved: 'active', Rejected: 'elective' };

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

export default function CoordinatorExitExams() {
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [status, setStatus] = useState('all');

  const [selected, setSelected] = useState(null);
  const [note, setNote] = useState('');
  const [noteError, setNoteError] = useState('');
  const [submitting, setSubmitting] = useState('');

  const fetchRequests = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await listAllExitExams({ status });
      setRequests(res?.data?.requests || []);
    } catch (err) {
      setError(apiErrorMessage(err, 'Failed to load exit-exam requests.'));
    } finally {
      setLoading(false);
    }
  }, [status]);

  useEffect(() => {
    fetchRequests();
  }, [fetchRequests]);

  const openReview = (request) => {
    setSelected(request);
    setNote(request.responseNote || '');
    setNoteError('');
    setError('');
    setNotice('');
  };

  useLinkedRequest(requests, openReview);

  const decide = async (decision) => {
    if (!selected) return;
    const trimmed = note.trim();
    if (!trimmed) {
      setNoteError('A response note is required for this decision.');
      return;
    }
    setSubmitting(decision);
    try {
      const res =
        decision === 'Approved'
          ? await approveExitExam(selected.id, trimmed)
          : await rejectExitExam(selected.id, trimmed);
      const updated = res?.data?.request;
      if (updated) {
        setSelected(updated);
        setRequests((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      }
      const code = updated?.course?.code || selected.course?.code || 'the course';
      setNotice(
        decision === 'Approved'
          ? `Approved. ${code} can now be represented by an exit exam in the graduation plan.`
          : `Rejected. ${code} must be placed in a valid term before the plan can be submitted.`,
      );
    } catch (err) {
      setNoteError(apiErrorMessage(err, `Failed to ${decision === 'Approved' ? 'approve' : 'reject'} the request.`));
    } finally {
      setSubmitting('');
    }
  };

  return (
    <section className="page cee-page">
      <PageHero
        eyebrow="Coordinator"
        title="Exit-Exam Requests"
        subtitle="Requests are for students with one failed course that cannot fit into their plan."
        actions={(
        <div className="cee-status-filter">
          <label htmlFor="cee-status">Status</label>
          <select id="cee-status" className="form-control" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="all">All</option>
            <option value="Pending">Pending</option>
            <option value="Approved">Approved</option>
            <option value="Rejected">Rejected</option>
          </select>
        </div>
        )}
      />

      {notice && <div className="cee-feedback cee-feedback-ok">{notice}</div>}
      {error && <div className="cee-feedback cee-feedback-error">{error}</div>}

      {loading ? (
        <LoadingState className="cee-loading" label="Loading exit-exam requests" />
      ) : requests.length === 0 ? (
        <div className="cee-empty">No exit-exam requests to review.</div>
      ) : (
        <div className="cee-table-wrap">
          <table className="cee-table">
            <thead>
              <tr>
                <th>Student</th>
                <th>Course</th>
                <th>Advisor</th>
                <th>Requested</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {requests.map((request) => (
                <tr key={request.id}>
                  <td>
                    <strong>{request.student?.fullName || request.student?.studentId || '—'}</strong>
                    <span className="cee-cell-sub">{request.student?.studentId}</span>
                  </td>
                  <td>
                    {request.course?.code}
                    <span className="cee-cell-sub">{request.course?.name}</span>
                  </td>
                  <td>{request.advisor?.fullName || '—'}</td>
                  <td>{formatDateTime(request.createdAt)}</td>
                  <td>
                    <Badge variant={STATUS_BADGE[request.status] || 'core'}>{request.status}</Badge>
                  </td>
                  <td className="cee-actions-cell">
                    <button type="button" className="btn-sm btn-secondary" onClick={() => openReview(request)}>
                      {request.status === 'Pending' ? 'Review' : 'View'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal isOpen={Boolean(selected)} onClose={() => (submitting ? null : setSelected(null))} title="Exit-exam request">
        {selected && (
          <div className="cee-detail">
            <dl className="cee-detail-meta">
              <div>
                <dt>Student</dt>
                <dd>
                  {selected.student?.fullName} ({selected.student?.studentId}) — {selected.student?.major}
                </dd>
              </div>
              <div>
                <dt>Course</dt>
                <dd>
                  {selected.course?.code} — {selected.course?.name} ({selected.course?.creditHours} credit hours)
                </dd>
              </div>
              <div>
                <dt>Advisor</dt>
                <dd>
                  {selected.advisor?.fullName} ({selected.advisor?.email})
                </dd>
              </div>
              <div>
                <dt>Status</dt>
                <dd>
                  <Badge variant={STATUS_BADGE[selected.status] || 'core'}>{selected.status}</Badge>
                </dd>
              </div>
            </dl>
            <div className="cee-reason">
              <h3>Why the course cannot be repeated</h3>
              <p>{selected.reason}</p>
            </div>
            {selected.status === 'Pending' ? (
              <>
                <div className="cee-field">
                  <label htmlFor="cee-note">Response note (required)</label>
                  <textarea
                    id="cee-note"
                    className="form-control"
                    rows={3}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Explain the decision…"
                  />
                  {noteError && <p className="cee-note-error">{noteError}</p>}
                </div>
                <div className="cee-decision-actions">
                  <button
                    type="button"
                    className="btn-secondary cee-reject"
                    onClick={() => decide('Rejected')}
                    disabled={Boolean(submitting)}
                  >
                    {submitting === 'Rejected' ? 'Rejecting…' : 'Reject request'}
                  </button>
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={() => decide('Approved')}
                    disabled={Boolean(submitting)}
                  >
                    {submitting === 'Approved' ? 'Approving…' : 'Approve request'}
                  </button>
                </div>
              </>
            ) : (
              <p className="cee-decided-note">
                <strong>Coordinator response:</strong> {selected.responseNote}
                <span className="cee-cell-sub"> · {formatDateTime(selected.reviewedAt)}</span>
              </p>
            )}
          </div>
        )}
      </Modal>
    </section>
  );
}
