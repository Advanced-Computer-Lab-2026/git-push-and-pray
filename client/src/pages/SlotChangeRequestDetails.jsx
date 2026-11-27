import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import PageHero from '../components/common/PageHero';
import { getSlotChangeRequestDetails } from '../services/slotChangeRequestService';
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
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;

    async function loadRequest() {
      setLoading(true);
      setError('');
      try {
        const response = await getSlotChangeRequestDetails(requestId);
        if (!response?.data?.request) throw new Error('The server returned an invalid slot-change request.');
        if (active) setRequest(response.data.request);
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
        </div>
      )}
    </section>
  );
}
