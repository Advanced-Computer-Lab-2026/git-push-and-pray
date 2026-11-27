import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import Badge from '../components/common/Badge';
import PageHero from '../components/common/PageHero';
import LoadingState from '../components/common/LoadingState';
import { listStaffSlotChangeRequests } from '../services/slotChangeService';
import { apiClient } from '../services/apiClient';
import './SlotChangeRequests.css';

const slotText = (slot) =>
  slot ? `${slot.day} ${slot.startTime}–${slot.endTime}${slot.room ? ` · ${slot.room}` : ''}` : '—';

export default function SlotChangeRequestDetails() {
  const { requestId } = useParams();
  const navigate = useNavigate();
  const [request, setRequest] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [alternatives, setAlternatives] = useState([]);
  const [selectedSlotId, setSelectedSlotId] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  const reload = async () => {
    const [requestsRes, alternativesRes] = await Promise.all([
      listStaffSlotChangeRequests(),
      apiClient.get(`/slot-change-requests/${encodeURIComponent(requestId)}/alternatives`).then(({ data }) => data),
    ]);
    if (!requestsRes?.success) throw new Error(requestsRes?.message || 'Failed to load slot-change request.');
    setRequest((requestsRes.data || []).find((item) => String(item.id) === String(requestId)) || null);
    if (!alternativesRes?.success) throw new Error(alternativesRes?.message || 'Failed to load slot alternatives.');
    setAlternatives(alternativesRes.data || []);
  };

  useEffect(() => {
    let cancelled = false;
    reload()
      .then(() => { if (!cancelled) setError(''); })
      .catch((err) => {
        if (!cancelled) setError(err?.response?.data?.message || err?.message || 'Failed to load slot-change request.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, [requestId]);

  const decide = async (decision) => {
    setSaving(true);
    setError('');
    try {
      await apiClient.patch(`/slot-change-requests/${encodeURIComponent(requestId)}/decision`, {
        decision,
        ...(decision === 'approve' ? { replacementSlotId: selectedSlotId } : {}),
        note,
      });
      await reload();
      setSelectedSlotId('');
    } catch (err) {
      setError(err?.response?.data?.message || err?.message || `Failed to ${decision} request.`);
    } finally {
      setSaving(false);
    }
  };

  const slotLabel = (slot) => `${slot.day} ${slot.startTime}–${slot.endTime}`;

  return (
    <main className="page sc-page">
      <PageHero title="Slot-Change Request Details" />
      <button type="button" className="btn-secondary btn-sm" onClick={() => navigate('/slot-change-requests')}>
        Back to requests
      </button>
      {loading ? (
        <LoadingState className="sc-loading" label="Loading slot-change request" />
      ) : error ? (
        <div className="sc-notice sc-notice-error" role="alert">{error}</div>
      ) : !request ? (
        <div className="sc-loading">Slot-change request not found.</div>
      ) : (
        <section className="sc-card">
          <h2>{request.courseCode} {request.courseName || ''}</h2>
          <p><strong>Student:</strong> {request.student?.fullName || '—'}</p>
          <p><strong>Component:</strong> {request.componentType}</p>
          <p><strong>Current slot:</strong> {slotText(request.currentSlot)}</p>
          <p><strong>Preference:</strong> {request.preferenceNote || '—'}</p>
          <p><strong>Status:</strong> <Badge>{request.status}</Badge></p>
        </section>
      )}
      {!loading && request && (
        <>
          <section className="sc-card">
            <h2>Compare slots</h2>
            <div className="sc-table-wrap">
              <table className="sc-table">
                <thead><tr><th>Slot</th><th>Group</th><th>Day</th><th>Time</th><th>Room</th><th>Seats left</th><th>Clash</th></tr></thead>
                <tbody>
                  {alternatives.map((slot) => {
                    const selected = selectedSlotId === slot.slotId;
                    return (
                      <tr key={slot.slotId} style={selected ? { background: 'var(--info-bg)', borderLeft: '4px solid var(--info)' } : undefined}>
                        <td>{slot.current ? <><strong>{slotLabel(slot)}</strong> <Badge>Current</Badge></> : slotLabel(slot)}{!slot.current && (
                          <button type="button" className="btn-secondary btn-sm" disabled={Boolean(slot.clash) || slot.seatsLeft < 1} onClick={() => setSelectedSlotId(slot.slotId)}>
                            {selected ? 'Selected' : 'Select'}
                          </button>
                        )}</td>
                        <td>{slot.groupNumber || '—'}</td><td>{slot.day}</td><td>{slot.startTime}–{slot.endTime}</td><td>{slot.room || '—'}</td>
                        <td>{slot.seatsLeft === null ? 'Unlimited' : slot.seatsLeft === 0 ? <span style={{ color: 'var(--danger)' }}>Full</span> : slot.seatsLeft}</td>
                        <td>{slot.clash ? <span style={{ color: 'var(--danger)' }}>Yes{slot.clashReason ? ` (${slot.clashReason})` : ''}</span> : <span style={{ color: 'var(--success)' }}>No</span>}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
          {request.status === 'Pending' && (
            <section className="sc-card">
              <h2>Decision</h2>
              {error && <div className="sc-notice sc-notice-error" role="alert">{error}</div>}
              <label htmlFor="slot-change-response-note">Response note</label>
              <textarea id="slot-change-response-note" className="form-control" rows={3} value={note} onChange={(event) => setNote(event.target.value)} />
              <div className="sc-actions-cell">
                <button type="button" className="btn-primary" disabled={saving || !selectedSlotId} onClick={() => decide('approve')}>Approve</button>
                <button type="button" className="btn-danger" disabled={saving} onClick={() => decide('reject')}>Reject</button>
              </div>
            </section>
          )}
        </>
      )}
    </main>
  );
}
