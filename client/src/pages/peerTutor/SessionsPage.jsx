import { useCallback, useEffect, useState } from 'react';
import Badge from '../../components/common/Badge';
import ExtraHoursPagination from '../../components/common/ExtraHoursPagination';
import LoadingState from '../../components/common/LoadingState';
import PageHero from '../../components/common/PageHero';
import SuccessToast from '../../components/common/SuccessToast';
import { useAuth } from '../../context/AuthContext';
import { peerTutorApi } from '../../services/peerTutorService';
import PairingMessages from './PairingMessages';
import { formatDateTime, usePagedList } from './peerTutorHooks';
import './PeerTutor.css';

function PairingDetail({ pairing, myId, onToast }) {
  const isTutor = String(pairing.tutor._id) === String(myId);
  const approved = pairing.status === 'approved';
  const [detail, setDetail] = useState(null);
  const [times, setTimes] = useState([]);
  const [form, setForm] = useState({ start: '', end: '' });
  const [ratings, setRatings] = useState({});
  const [error, setError] = useState('');
  const sessions = usePagedList((page) => peerTutorApi.sessions(pairing._id, page), [pairing._id]);

  const load = useCallback(async () => {
    try {
      setDetail(await peerTutorApi.pairing(pairing._id));
      setTimes(approved ? await peerTutorApi.suggestedTimes(pairing._id) : []);
    } catch (err) {
      setError(err.message);
    }
  }, [pairing._id, approved]);
  useEffect(() => { load(); }, [load]);

  const schedule = async (event) => {
    event.preventDefault();
    setError('');
    try {
      await peerTutorApi.scheduleSession(pairing._id, new Date(form.start).toISOString(), new Date(form.end).toISOString());
      onToast('Session scheduled. The other student was notified.');
      setForm({ start: '', end: '' });
      sessions.refresh(1);
    } catch (err) {
      setError(err.message);
    }
  };

  const confirm = async (session) => {
    setError('');
    try {
      const result = await peerTutorApi.confirmSession(session._id, isTutor ? undefined : Number(ratings[session._id]) || undefined);
      onToast(result.reward ? `Session verified. Reward: ${result.reward.amount} (${result.reward.status}).` : 'Session confirmed.');
      sessions.refresh();
    } catch (err) {
      setError(err.message);
    }
  };

  const mine = (s) => (isTutor ? s.tutorConfirmed : s.tuteeConfirmed);

  return (
    <section className="card pt-section">
      <h2>{pairing.course.code} with {isTutor ? pairing.tutee.fullName : pairing.tutor.fullName}</h2>
      <p className="pt-muted">You are the {isTutor ? 'tutor' : 'tutee'}. Status: {pairing.status}.</p>
      {isTutor && (
        <div className="pt-row">
          <strong>Topics to focus on:</strong>
          {(detail?.weakTopics || []).map((t) => <span key={t} className="pt-chip is-weak">{t}</span>)}
          {detail && detail.weakTopics?.length === 0 && <span className="pt-muted">No pre-test report yet.</span>}
        </div>
      )}
      {error && <p className="pt-error" role="alert">{error}</p>}

      {approved && (
        <>
          <h2>Times you are both free</h2>
          <div className="pt-row">
            {times.slice(0, 8).map((t) => <span key={`${t.day}${t.start}`} className="pt-chip">{t.day} {t.start}–{t.end}</span>)}
            {times.length === 0 && <span className="pt-muted">No shared free time found in your processed schedules.</span>}
          </div>
          <form className="pt-row" onSubmit={schedule}>
            <div className="form-group">
              <label htmlFor="pt-start">Start</label>
              <input id="pt-start" type="datetime-local" className="form-control" required value={form.start}
                onChange={(e) => setForm({ ...form, start: e.target.value })} />
            </div>
            <div className="form-group">
              <label htmlFor="pt-end">End</label>
              <input id="pt-end" type="datetime-local" className="form-control" required value={form.end}
                onChange={(e) => setForm({ ...form, end: e.target.value })} />
            </div>
            <button type="submit" className="btn-primary btn-sm">Schedule session</button>
          </form>
        </>
      )}

      <h2>Sessions</h2>
      {sessions.loading ? <LoadingState label="Loading sessions" compact /> : (
        <div className="pt-table-wrap">
          <table className="pt-table">
            <thead><tr><th>When</th><th>Tutor</th><th>Tutee</th><th>Paid hours</th><th aria-label="Actions" /></tr></thead>
            <tbody>
              {sessions.items.map((s) => (
                <tr key={s._id}>
                  <td>{formatDateTime(s.start)} – {formatDateTime(s.end)}</td>
                  <td>{s.tutorConfirmed ? 'Confirmed' : 'Waiting'}</td>
                  <td>{s.tuteeConfirmed ? `Confirmed${s.rating ? ` ★${s.rating}` : ''}` : 'Waiting'}</td>
                  <td>{s.rewarded ? s.paidHours : '—'}</td>
                  <td>
                    {!mine(s) && new Date(s.end) <= new Date() && (
                      <div className="pt-row">
                        {!isTutor && (
                          <select aria-label="Rate this session" className="form-control" value={ratings[s._id] || ''}
                            onChange={(e) => setRatings({ ...ratings, [s._id]: e.target.value })}>
                            <option value="">Rate</option>
                            {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} ★</option>)}
                          </select>
                        )}
                        <button type="button" className="btn-secondary btn-sm" onClick={() => confirm(s)}>Confirm it happened</button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
              {sessions.items.length === 0 && <tr><td colSpan={5} className="pt-muted">No sessions yet.</td></tr>}
            </tbody>
          </table>
        </div>
      )}
      <ExtraHoursPagination page={sessions.page} totalPages={sessions.totalPages} onPageChange={sessions.setPage} />

      {(approved || pairing.status === 'completed') && (
        <>
          <h2>Messages</h2>
          <PairingMessages pairingId={pairing._id} canWrite />
        </>
      )}
    </section>
  );
}

export default function SessionsPage() {
  const { user } = useAuth();
  const myId = user?._id || user?.id;
  const [selected, setSelected] = useState(null);
  const [toast, setToast] = useState('');
  const pairings = usePagedList((page) => peerTutorApi.pairings({ page }));

  return (
    <div className="page">
      <PageHero title="Tutoring Sessions" subtitle="Your pairings, shared free time, sessions and messages. Tutors are rewarded only after both of you confirm a session." />
      <SuccessToast message={toast} onDismiss={() => setToast('')} />
      <div className="pt-grid">
        <section className="card pt-section">
          <h2>My pairings</h2>
          {pairings.loading ? <LoadingState label="Loading pairings" compact /> : (
            <ul className="pt-list">
              {pairings.items.map((p) => (
                <li key={p._id}>
                  <button type="button" className={selected?._id === p._id ? 'btn-primary btn-sm' : 'btn-secondary btn-sm'} onClick={() => setSelected(p)}>
                    {p.course.code} · {String(p.tutor._id) === String(myId) ? `tutoring ${p.tutee.fullName}` : `tutored by ${p.tutor.fullName}`}
                  </button>{' '}
                  <Badge variant={p.status === 'approved' ? 'core' : 'elective'}>{p.status}</Badge>
                </li>
              ))}
              {pairings.items.length === 0 && <li className="pt-muted">No pairings yet. Use Find a Tutor to request one.</li>}
            </ul>
          )}
          {pairings.error && <p className="pt-error">{pairings.error}</p>}
          <ExtraHoursPagination page={pairings.page} totalPages={pairings.totalPages} onPageChange={pairings.setPage} />
        </section>
        {selected && <PairingDetail key={selected._id} pairing={selected} myId={myId} onToast={setToast} />}
      </div>
    </div>
  );
}
