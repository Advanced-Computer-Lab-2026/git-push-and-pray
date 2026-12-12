import { useState } from 'react';
import Badge from '../../components/common/Badge';
import ExtraHoursPagination from '../../components/common/ExtraHoursPagination';
import LoadingState from '../../components/common/LoadingState';
import Modal from '../../components/common/Modal';
import OpportunityCompass from './OpportunityCompass';
import PageHero from '../../components/common/PageHero';
import SearchField from '../../components/common/SearchField';
import SuccessToast from '../../components/common/SuccessToast';
import { opportunityApi } from '../../services/opportunityService';
import { useDebounced, usePagedList } from '../peerTutor/peerTutorHooks';
import { CATEGORIES, PAY, TYPES, categoryLabel, formatDate, formatPeriod, formatReward, signupStatus } from './opportunityFormat';
import './Opportunities.css';

const EMPTY = {
  title: '', department: '', category: 'childcare', description: '', commitment: '',
  startDate: '', endDate: '', type: 'paid', pay: PAY.min, places: '', status: 'open',
};
const toForm = (opportunity) => ({
  ...Object.fromEntries(Object.keys(EMPTY).map((field) => [field, opportunity[field] ?? ''])),
  type: opportunity.type || 'paid',
  pay: opportunity.type === 'volunteer' ? PAY.min : opportunity.pay,
  startDate: opportunity.startDate.slice(0, 10),
  endDate: opportunity.endDate.slice(0, 10),
});

const stateOf = (opportunity) => {
  if (opportunity.hasEnded) return { label: 'Ended', variant: 'elective' };
  if (opportunity.hasStarted) return { label: 'In progress', variant: 'upcoming' };
  return opportunity.status === 'open' ? { label: 'Open', variant: 'active' } : { label: 'Closed', variant: 'elective' };
};

function OpportunityForm({ opportunity, onClose, onSaved }) {
  const [form, setForm] = useState(opportunity ? toForm(opportunity) : EMPTY);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const bind = (field) => ({
    id: `opp-${field}`,
    className: 'form-control',
    value: form[field],
    onChange: (event) => setForm({ ...form, [field]: event.target.value }),
  });

  const save = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    const payload = {
      ...form,
      pay: form.type === 'volunteer' ? 0 : Number(form.pay),
      places: form.places === '' ? null : Number(form.places),
    };
    try {
      if (opportunity) await opportunityApi.update(opportunity._id, payload);
      else await opportunityApi.create(payload);
      onSaved();
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={opportunity ? 'Edit opportunity' : 'New opportunity'}
      footer={(
        <>
          <button type="button" className="btn-secondary" onClick={onClose}>Cancel</button>
          <button type="submit" form="opp-form" className="btn-primary" disabled={saving}>{saving ? 'Saving…' : 'Save opportunity'}</button>
        </>
      )}
    >
      <form id="opp-form" className="opp-form" onSubmit={save}>
        <div className="form-group is-wide">
          <label htmlFor="opp-title">Title</label>
          <input {...bind('title')} required maxLength={120} />
        </div>
        <div className="form-group">
          <label htmlFor="opp-department">Department</label>
          <input {...bind('department')} required maxLength={120} />
        </div>
        <div className="form-group">
          <label htmlFor="opp-category">Category</label>
          <select {...bind('category')}>
            {CATEGORIES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
          </select>
        </div>
        <div className="form-group is-wide">
          <label htmlFor="opp-description">Description</label>
          <textarea {...bind('description')} rows={4} required maxLength={2000} />
        </div>
        <div className="form-group is-wide">
          <label htmlFor="opp-commitment">Commitment (optional)</label>
          <input {...bind('commitment')} maxLength={160} placeholder="Two afternoons a week" />
        </div>
        <div className="form-group">
          <label htmlFor="opp-startDate">First day</label>
          <input {...bind('startDate')} type="date" required disabled={opportunity?.hasStarted} />
        </div>
        <div className="form-group">
          <label htmlFor="opp-endDate">Last day</label>
          <input {...bind('endDate')} type="date" required />
        </div>
        <div className="form-group">
          <label htmlFor="opp-type">Type</label>
          <select {...bind('type')}>
            {TYPES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
          </select>
        </div>
        {form.type === 'volunteer' ? (
          <div className="form-group">
            <span className="opp-form-label">Pay</span>
            <p className="opp-muted opp-form-note">Unpaid. Students volunteer and still earn a certificate for the full duration.</p>
          </div>
        ) : (
          <div className="form-group">
            <label htmlFor="opp-pay">{`Pay in EGP (${PAY.min} to ${PAY.max})`}</label>
            <input {...bind('pay')} type="number" required min={PAY.min} max={PAY.max} />
          </div>
        )}
        <div className="form-group">
          <label htmlFor="opp-places">Places (empty for no limit)</label>
          <input {...bind('places')} type="number" min={1} max={1000} />
        </div>
        <div className="form-group">
          <label htmlFor="opp-status">Sign-ups</label>
          <select {...bind('status')}>
            <option value="open">Open</option>
            <option value="closed">Closed</option>
          </select>
        </div>
        {error && <p className="modal-error is-wide" role="alert">{error}</p>}
      </form>
    </Modal>
  );
}

function SignupsModal({ opportunity, onClose, onDecided }) {
  const [selected, setSelected] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const list = usePagedList((page) => opportunityApi.signups(opportunity._id, page));
  const toggle = (id) => setSelected((ids) => (ids.includes(id) ? ids.filter((other) => other !== id) : [...ids, id]));

  const decide = async (decision) => {
    setBusy(true);
    setError('');
    try {
      const { updated } = await opportunityApi.decideCompletions(opportunity._id, selected, decision);
      onDecided(`${updated} sign-up(s) recorded as ${decision === 'completed' ? 'completed' : 'not completed'}.`);
      setSelected([]);
      list.refresh();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={`Sign-ups: ${opportunity.title}`}
      footer={opportunity.hasEnded && (
        <>
          <button type="button" className="btn-secondary" disabled={busy || !selected.length} onClick={() => decide('not-completed')}>Not completed</button>
          <button type="button" className="btn-primary" disabled={busy || !selected.length} onClick={() => decide('completed')}>Confirm completion ({selected.length})</button>
        </>
      )}
    >
      <p className="opp-muted opp-modal-note">
        {opportunity.hasEnded
          ? 'Select the students who completed the full duration. Confirming gives them their certificate and cannot be undone.'
          : `You can confirm completion after the last day, ${formatDate(opportunity.endDate)}.`}
      </p>
      {(error || list.error) && <p className="opp-error" role="alert">{error || list.error}</p>}
      {list.loading && !list.items.length ? <LoadingState label="Loading sign-ups" compact /> : (
        <div className="opp-table-wrap">
          <table className="opp-table">
            <thead>
              <tr>
                {opportunity.hasEnded && <th aria-label="Select" />}
                <th>Student</th><th>ID</th><th>Status</th>
              </tr>
            </thead>
            <tbody>
              {list.items.map((signup) => {
                const badge = signupStatus({ status: signup.status, opportunity });
                const name = signup.student?.fullName || 'Deleted account';
                return (
                  <tr key={signup._id}>
                    {opportunity.hasEnded && (
                      <td>
                        {signup.status === 'active' && (
                          <input type="checkbox" aria-label={`Select ${name}`} checked={selected.includes(signup._id)} onChange={() => toggle(signup._id)} />
                        )}
                      </td>
                    )}
                    <td>{name}</td>
                    <td>{signup.studentId || '—'}</td>
                    <td><Badge variant={badge.variant}>{badge.label}</Badge></td>
                  </tr>
                );
              })}
              {list.items.length === 0 && <tr><td colSpan={4} className="opp-muted">Nobody has signed up yet.</td></tr>}
            </tbody>
          </table>
        </div>
      )}
      {list.totalPages > 1 && <ExtraHoursPagination page={list.page} totalPages={list.totalPages} onPageChange={list.setPage} />}
    </Modal>
  );
}

export default function ManageOpportunitiesPage() {
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState(null); // an opportunity, or 'new'
  const [viewing, setViewing] = useState(null);
  const [toast, setToast] = useState('');
  const q = useDebounced(search.trim());
  const list = usePagedList((page) => opportunityApi.all({ q, page }), [q]);

  const saved = () => {
    setEditing(null);
    setToast('Opportunity saved.');
    list.refresh();
  };

  return (
    <div className="page opp-page">
      <PageHero
        eyebrow="Campus work"
        motif={<OpportunityCompass />}
        title="Manage Opportunities"
        subtitle="Publish paid work and unpaid volunteering for students, and confirm who completed the full duration."
        actions={<button type="button" className="btn-primary" onClick={() => setEditing('new')}>New opportunity</button>}
      />
      <SuccessToast message={toast} onDismiss={() => setToast('')} />
      <section className="card opp-section" aria-label="All opportunities">
        <div className="opp-filters">
          <SearchField id="opp-search" label="Search" placeholder="Title, department or keyword" value={search} onChange={setSearch} />
        </div>
        {list.error && <p className="opp-error" role="alert">{list.error}</p>}
        {list.loading && !list.items.length ? <LoadingState label="Loading opportunities" /> : (
          <div className="opp-table-wrap">
            <table className="opp-table">
              <thead>
                <tr><th>Opportunity</th><th>Duration</th><th>Pay</th><th>Places taken</th><th>Status</th><th aria-label="Actions" /></tr>
              </thead>
              <tbody>
                {list.items.map((item) => {
                  const state = stateOf(item);
                  return (
                    <tr key={item._id}>
                      <td><strong>{item.title}</strong><span className="opp-muted">{item.department} · {categoryLabel(item.category)}</span></td>
                      <td>{item.durationLabel}<span className="opp-muted">{formatPeriod(item)}</span></td>
                      <td className="opp-nowrap">{formatReward(item)}</td>
                      <td>{item.placesTaken}{item.places === null ? '' : ` of ${item.places}`}</td>
                      <td><Badge variant={state.variant}>{state.label}</Badge></td>
                      <td>
                        <div className="opp-row-actions">
                          <button type="button" className="opp-quiet-btn" onClick={() => setViewing(item)} aria-label={`Sign-ups for ${item.title}`}>Sign-ups</button>
                          {!item.hasEnded && (
                            <button type="button" className="opp-quiet-btn" onClick={() => setEditing(item)} aria-label={`Edit ${item.title}`}>Edit</button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {!list.loading && list.items.length === 0 && <tr><td colSpan={6} className="opp-muted">No opportunities found.</td></tr>}
              </tbody>
            </table>
          </div>
        )}
        {list.totalPages > 1 && <ExtraHoursPagination page={list.page} totalPages={list.totalPages} onPageChange={list.setPage} />}
      </section>

      {editing && <OpportunityForm opportunity={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={saved} />}
      {viewing && <SignupsModal opportunity={viewing} onClose={() => setViewing(null)} onDecided={setToast} />}
    </div>
  );
}
