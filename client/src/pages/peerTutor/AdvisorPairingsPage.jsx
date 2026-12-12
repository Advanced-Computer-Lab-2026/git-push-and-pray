import { useState } from 'react';
import Badge from '../../components/common/Badge';
import ExtraHoursPagination from '../../components/common/ExtraHoursPagination';
import LoadingState from '../../components/common/LoadingState';
import Modal from '../../components/common/Modal';
import TutorHeader from './TutorHeader';
import { peerTutorApi } from '../../services/peerTutorService';
import PairingMessages from './PairingMessages';
import { usePagedList } from './peerTutorHooks';
import './PeerTutor.css';

const STATUSES = ['', 'pending', 'approved', 'rejected', 'completed'];
const change = (p) => (p.preScore != null && p.postScore != null ? p.postScore - p.preScore : null);

export default function AdvisorPairingsPage() {
  const [status, setStatus] = useState('approved');
  const [messagesFor, setMessagesFor] = useState(null);
  const [error, setError] = useState('');
  const pairings = usePagedList((page) => peerTutorApi.pairings({ page, status }), [status]);

  const setReward = async (id, rewardType) => {
    setError('');
    try {
      await peerTutorApi.setRewardType(id, rewardType);
      pairings.refresh();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="page pt-page">
      <TutorHeader title="Pairing Monitor" subtitle="Follow every pairing: sessions, verified hours, pre/post scores, reward type and messages." />
      <section className="card pt-section">
        <div className="form-group">
          <label htmlFor="pt-status">Status</label>
          <select id="pt-status" className="form-control" value={status} onChange={(e) => setStatus(e.target.value)}>
            {STATUSES.map((s) => <option key={s} value={s}>{s || 'All'}</option>)}
          </select>
        </div>
        {error && <p className="pt-error" role="alert">{error}</p>}
        {pairings.loading ? <LoadingState label="Loading pairings" compact /> : (
          <div className="pt-table-wrap">
            <table className="pt-table">
              <thead>
                <tr><th>Course</th><th>Tutor</th><th>Tutee</th><th>Status</th><th>Sessions (verified)</th><th>Paid hours</th><th>Pre → Post</th><th>Reward</th><th aria-label="Actions" /></tr>
              </thead>
              <tbody>
                {pairings.items.map((p) => (
                  <tr key={p._id}>
                    <td>{p.course.code}</td>
                    <td>{p.tutor.fullName}</td>
                    <td>{p.tutee.fullName}</td>
                    <td><Badge variant={p.status === 'approved' ? 'core' : 'elective'}>{p.status}</Badge></td>
                    <td>{p.sessionCount} ({p.confirmedSessions})</td>
                    <td>{p.paidHours}</td>
                    <td>{p.preScore ?? '—'} → {p.postScore ?? '—'}{change(p) !== null && ` (${change(p) > 0 ? '+' : ''}${change(p)})`}</td>
                    <td>
                      <select aria-label="Reward type" className="form-control" value={p.rewardType} onChange={(e) => setReward(p._id, e.target.value)}>
                        <option value="wallet">Wallet</option>
                        <option value="extraHoursVoucher">Extra-hours voucher (advising students only)</option>
                      </select>
                    </td>
                    <td><button type="button" className="btn-secondary btn-sm" onClick={() => setMessagesFor(p)}>Messages</button></td>
                  </tr>
                ))}
                {pairings.items.length === 0 && <tr><td colSpan={9} className="pt-muted">No pairings.</td></tr>}
              </tbody>
            </table>
          </div>
        )}
        {pairings.error && <p className="pt-error">{pairings.error}</p>}
        <ExtraHoursPagination page={pairings.page} totalPages={pairings.totalPages} onPageChange={pairings.setPage} />
      </section>
      <Modal isOpen={Boolean(messagesFor)} onClose={() => setMessagesFor(null)}
        title={messagesFor ? `Messages: ${messagesFor.tutor.fullName} & ${messagesFor.tutee.fullName}` : ''}>
        {messagesFor && <PairingMessages pairingId={messagesFor._id} canWrite={false} />}
      </Modal>
    </div>
  );
}
