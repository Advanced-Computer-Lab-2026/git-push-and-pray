import { useState } from 'react';
import ExtraHoursPagination from '../../components/common/ExtraHoursPagination';
import LoadingState from '../../components/common/LoadingState';
import TutorHeader from './TutorHeader';
import SuccessToast from '../../components/common/SuccessToast';
import { peerTutorApi } from '../../services/peerTutorService';
import { usePagedList } from './peerTutorHooks';
import './PeerTutor.css';

/** Table with checkboxes and batch approve/reject actions. */
function BatchTable({ title, list, columns, onDecide, extraActions }) {
  const [selected, setSelected] = useState([]);
  const toggle = (id) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  const allIds = list.items.map((item) => item._id);
  const decide = async (decision) => {
    await onDecide(selected, decision);
    setSelected([]);
    list.refresh(1);
  };

  return (
    <section className="card pt-section">
      <h2>{title}</h2>
      <div className="pt-row">
        <button type="button" className="btn-primary btn-sm" disabled={!selected.length} onClick={() => decide('approved')}>Approve selected ({selected.length})</button>
        <button type="button" className="btn-danger btn-sm" disabled={!selected.length} onClick={() => decide('rejected')}>Reject selected</button>
        {extraActions}
      </div>
      {list.loading ? <LoadingState label="Loading" compact /> : (
        <div className="pt-table-wrap">
          <table className="pt-table">
            <thead>
              <tr>
                <th>
                  <input type="checkbox" aria-label="Select all" checked={allIds.length > 0 && selected.length === allIds.length}
                    onChange={(e) => setSelected(e.target.checked ? allIds : [])} />
                </th>
                {columns.map((c) => <th key={c.label}>{c.label}</th>)}
              </tr>
            </thead>
            <tbody>
              {list.items.map((item) => (
                <tr key={item._id} className={selected.includes(item._id) ? 'is-selected' : ''}>
                  <td><input type="checkbox" aria-label="Select row" checked={selected.includes(item._id)} onChange={() => toggle(item._id)} /></td>
                  {columns.map((c) => <td key={c.label}>{c.render(item)}</td>)}
                </tr>
              ))}
              {list.items.length === 0 && <tr><td colSpan={columns.length + 1} className="pt-muted">Nothing waiting for approval.</td></tr>}
            </tbody>
          </table>
        </div>
      )}
      {list.error && <p className="pt-error">{list.error}</p>}
      <ExtraHoursPagination page={list.page} totalPages={list.totalPages} onPageChange={list.setPage} />
    </section>
  );
}

export default function AdvisorApprovalsPage() {
  const [toast, setToast] = useState('');
  const [error, setError] = useState('');
  const [rewardType, setRewardType] = useState('wallet');
  const tutors = usePagedList((page) => peerTutorApi.tutorProfiles({ status: 'pending', page }));
  const pairings = usePagedList((page) => peerTutorApi.pairings({ status: 'pending', page }));

  const run = (fn) => async (ids, decision) => {
    setError('');
    try {
      const result = await fn(ids, decision);
      setToast(`${result.updated} item(s) ${decision}.`);
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="page pt-page">
      <TutorHeader title="Peer Tutor Approvals" subtitle="Approve tutors and tutoring pairings. Select several rows to decide in one step." />
      <SuccessToast message={toast} onDismiss={() => setToast('')} />
      {error && <p className="pt-error" role="alert">{error}</p>}
      <div className="pt-grid">
        <BatchTable
          title="Tutor applications"
          list={tutors}
          onDecide={run(peerTutorApi.decideTutors)}
          columns={[
            { label: 'Student', render: (p) => p.student.fullName },
            { label: 'Course', render: (p) => p.course.code },
            { label: 'GPA / grade', render: (p) => `${p.eligibility?.gpa ?? '—'} / ${p.eligibility?.courseGradePoint ?? '—'}` },
          ]}
        />
        <BatchTable
          title="Pairing requests"
          list={pairings}
          onDecide={run((ids, decision) => peerTutorApi.decidePairings(ids, decision, rewardType))}
          extraActions={(
            <select aria-label="Reward type for approved pairings" className="form-control" value={rewardType} onChange={(e) => setRewardType(e.target.value)}>
              <option value="wallet">Reward: wallet</option>
              <option value="extraHoursVoucher">Reward: extra-hours voucher (advising-student tutors only)</option>
            </select>
          )}
          columns={[
            { label: 'Tutor', render: (p) => p.tutor.fullName },
            { label: 'Tutee', render: (p) => p.tutee.fullName },
            { label: 'Course', render: (p) => p.course.code },
          ]}
        />
      </div>
    </div>
  );
}
