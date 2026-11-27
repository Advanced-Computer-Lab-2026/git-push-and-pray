import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import PageHero from '../components/common/PageHero';
import { getSlotChangeRequestDetails, getSlotAlternatives, decideSlotChangeRequest } from '../services/slotChangeRequestService';
import './SlotChangeRequests.css';

const dateTimeFormatter = new Intl.DateTimeFormat('en-GB', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

function formatDateTime(value) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : dateTimeFormatter.format(date);
}

function formatSlot(slot) {
  if (!slot) return '—';
  const parts = [
    slot.groupNumber ? `Group ${slot.groupNumber}` : '',
    slot.day,
    slot.startTime && slot.endTime ? `${slot.startTime}-${slot.endTime}` : '',
    slot.room,
  ].filter(Boolean);
  return parts.length ? parts.join(' · ') : '—';
}

export default function SlotChangeRequestDetails() {
  const { requestId } = useParams();
  const [request, setRequest] = useState(null);
  const [alternatives, setAlternatives] = useState([]);
  const [currentAlternative, setCurrentAlternative] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [responseNote, setResponseNote] = useState('');
  const [selectedAlternativeId, setSelectedAlternativeId] = useState('');
  const [deciding, setDeciding] = useState(false);

  useEffect(() => {
    let active = true;

    async function loadRequest() {
      setLoading(true);
      setError('');
      try {
        const [detailsResponse, alternativesResponse] = await Promise.all([
          getSlotChangeRequestDetails(requestId),
          getSlotAlternatives(requestId),
        ]);
        if (!detailsResponse?.data?.request) throw new Error('The server returned an invalid slot-change request.');
        if (active) {
          setRequest(detailsResponse.data.request);
          setCurrentAlternative(alternativesResponse?.data?.current || null);
          setAlternatives(Array.isArray(alternativesResponse?.data?.alternatives)
            ? alternativesResponse.data.alternatives
            : []);
        }
      } catch (loadError) {
        if (active) {
          setError(loadError?.response?.data?.message || loadError?.message || 'Unable to load slot-change request.');
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    loadRequest();
    return () => { active = false; };
  }, [requestId]);

  const submitDecision = async (decision) => {
    setDeciding(true);
    setError('');
    try {
      if (decision === 'approve' && !selectedAlternativeId) {
        throw new Error('Choose a replacement slot before approving.');
      }
      await decideSlotChangeRequest(
        requestId,
        decision,
        responseNote,
        decision === 'approve' ? selectedAlternativeId : undefined,
      );
      const [detailsResponse, alternativesResponse] = await Promise.all([
        getSlotChangeRequestDetails(requestId),
        getSlotAlternatives(requestId),
      ]);
      setRequest(detailsResponse?.data?.request || null);
      setCurrentAlternative(alternativesResponse?.data?.current || null);
      setAlternatives(Array.isArray(alternativesResponse?.data?.alternatives)
        ? alternativesResponse.data.alternatives
        : []);
    } catch (decisionError) {
      setError(decisionError?.response?.data?.message || decisionError?.message || 'Unable to save the decision.');
    } finally {
      setDeciding(false);
    }
  };

  return (
    <section className="page slot-change-page">
      <Link to="/advising/slot-change-requests" className="page-back-link">← Back</Link>
      <PageHero
        iconPath="/slot-change-requests"
        title="Slot-Change Request"
        subtitle="Advising-student request details."
      />

      {loading && <p className="slot-change-empty" role="status">Loading request…</p>}
      {error && <p className="slot-change-empty" role="alert">{error}</p>}

      {!loading && !error && request && (
        <div className="slot-change-details">
          <section className="slot-change-details-card">
            <h2>Request summary</h2>
            <dl className="slot-change-details-grid">
              <div><dt>Status</dt><dd>{request.status || '—'}</dd></div>
              <div><dt>Course</dt><dd>{request.course?.courseCode ? `${request.course.courseCode}${request.course.courseName ? ` — ${request.course.courseName}` : ''}` : '—'}</dd></div>
              <div><dt>Component</dt><dd>{request.componentType || '—'}</dd></div>
              <div><dt>Submitted</dt><dd>{formatDateTime(request.createdAt)}</dd></div>
              <div><dt>Responded</dt><dd>{formatDateTime(request.respondedAt)}</dd></div>
            </dl>
          </section>

          <section className="slot-change-details-card">
            <h2>Student</h2>
            <dl className="slot-change-details-grid">
              <div><dt>Name</dt><dd>{request.fullName || '—'}</dd></div>
              <div><dt>Student ID</dt><dd>{request.studentId || '—'}</dd></div>
              <div><dt>Advisor</dt><dd>{request.advisorName || '—'}</dd></div>
            </dl>
          </section>

          <section className="slot-change-details-card">
            <h2>Current slot</h2>
            <p className="slot-change-note">{formatSlot(request.currentSlot)}</p>
          </section>

          <section className="slot-change-details-card">
            <h2>Requested slot</h2>
            <p className="slot-change-note">{request.requestedSlot ? formatSlot(request.requestedSlot) : 'No replacement requested'}</p>
          </section>

          <section className="slot-change-details-card">
            <h2>Student and response notes</h2>
            <div className="slot-change-notes">
              <div><dt>Student note</dt><p className="slot-change-note">{request.studentNote || '—'}</p></div>
              <div><dt>Response note</dt><p className="slot-change-note">{request.responseNote || '—'}</p></div>
            </div>
          </section>

          <section className="slot-change-details-card">
            <h2>Alternatives</h2>
            {currentAlternative && (
              <p className="slot-change-note">
                Current slot seats remaining: {currentAlternative.seatsRemaining === 'Unlimited' ? 'Unlimited' : currentAlternative.seatsRemaining ?? '—'}
              </p>
            )}
            {alternatives.length === 0 ? (
              <p className="slot-change-empty">No other slots of this type are published.</p>
            ) : (
              <div className="slot-change-results-card">
                <table className="slot-change-table">
                  <thead>
                    <tr>
                      <th scope="col">Group</th>
                      <th scope="col">Day</th>
                      <th scope="col">Time</th>
                      <th scope="col">Room</th>
                      <th scope="col">Seats remaining</th>
                      <th scope="col">Clash</th>
                    </tr>
                  </thead>
                  <tbody>
                    {alternatives.map((slot) => (
                      <tr
                        key={slot.id}
                        className={`${slot.clash ? 'slot-change-clash-row' : ''} ${selectedAlternativeId === slot.id ? 'slot-change-selected-row' : ''} ${request.status === 'Pending' ? 'slot-change-row' : ''}`}
                        onClick={() => {
                          if (request.status === 'Pending') setSelectedAlternativeId(slot.id);
                        }}
                      >
                        <td>{slot.groupNumber || '—'}</td>
                        <td>{slot.day || '—'}</td>
                        <td>{slot.startTime && slot.endTime ? `${slot.startTime}-${slot.endTime}` : '—'}</td>
                        <td>{slot.location || '—'}</td>
                        <td>{slot.seatsRemaining === 'Unlimited' ? 'Unlimited' : slot.seatsRemaining ?? '—'}</td>
                        <td>{slot.clash ? 'Yes' : 'No'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {request.status === 'Pending' ? (
            <section className="slot-change-decision-card">
              <h2>Decision</h2>
              <div className="slot-change-decision-actions">
                <button type="button" className="btn btn-primary" onClick={() => submitDecision('approve')} disabled={deciding}>
                  {deciding ? 'Approving…' : 'Approve'}
                </button>
                <button type="button" className="btn btn-danger" onClick={() => submitDecision('reject')} disabled={deciding}>
                  {deciding ? 'Rejecting…' : 'Reject'}
                </button>
              </div>
              <div className="slot-change-response-note">
                <label htmlFor="responseNote">Response note (optional)</label>
                <textarea id="responseNote" value={responseNote} onChange={(event) => setResponseNote(event.target.value)} disabled={deciding} />
              </div>
            </section>
          ) : (
            <section className="slot-change-details-card">
              <h2>Decision</h2>
              <p className="slot-change-note">{request.status || 'Decided'}{request.respondedAt ? ` · ${formatDateTime(request.respondedAt)}` : ''}</p>
            </section>
          )}
        </div>
      )}
    </section>
  );
}
