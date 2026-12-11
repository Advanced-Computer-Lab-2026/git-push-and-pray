import { useEffect, useState } from 'react';
import LoadingState from '../../components/common/LoadingState';
import PageHero from '../../components/common/PageHero';
import SuccessToast from '../../components/common/SuccessToast';
import { peerTutorApi } from '../../services/peerTutorService';
import './PeerTutor.css';

const FIELDS = [
  { name: 'minGPA', label: 'Minimum GPA (GUC scale, at or better)', step: 0.1, min: 0.7, max: 5 },
  { name: 'minCourseGrade', label: 'Minimum course grade (GUC scale, at or better)', step: 0.1, min: 0.7, max: 5 },
  { name: 'hourlyReward', label: 'Reward per verified hour (EGP)', step: 1, min: 0 },
  { name: 'improvementBonus', label: 'Improvement bonus (EGP)', step: 1, min: 0 },
  { name: 'weeklyHoursCap', label: 'Paid hours cap per pair per week', step: 0.5, min: 0, max: 40 },
  { name: 'termBudget', label: 'Term budget (EGP)', step: 1, min: 0 },
];

export default function AdminPolicyPage() {
  const [policy, setPolicy] = useState(null);
  const [results, setResults] = useState(null);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');

  const loadResults = () => peerTutorApi.getResults().then(setResults).catch((err) => setError(err.message));
  useEffect(() => {
    peerTutorApi.getPolicy().then(setPolicy).catch((err) => setError(err.message));
    loadResults();
  }, []);

  const save = async (event) => {
    event.preventDefault();
    setError('');
    try {
      const payload = Object.fromEntries(FIELDS.map((f) => [f.name, Number(policy[f.name])]));
      setPolicy(await peerTutorApi.savePolicy({ ...payload, termLabel: policy.termLabel }));
      setToast('Policy saved.');
      loadResults();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="page">
      <PageHero title="Peer Tutor Program" subtitle="Set eligibility and reward policy, and follow the program's results for the term." />
      <SuccessToast message={toast} onDismiss={() => setToast('')} />
      {error && <p className="pt-error" role="alert">{error}</p>}
      <div className="pt-grid">
        {!policy ? <LoadingState label="Loading policy" /> : (
          <form className="card pt-section" onSubmit={save}>
            <h2>Policy</h2>
            {FIELDS.map((f) => (
              <div className="form-group" key={f.name}>
                <label htmlFor={`pt-${f.name}`}>{f.label}</label>
                <input id={`pt-${f.name}`} type="number" className="form-control" required step={f.step} min={f.min} max={f.max}
                  value={policy[f.name]} onChange={(e) => setPolicy({ ...policy, [f.name]: e.target.value })} />
              </div>
            ))}
            <div className="form-group">
              <label htmlFor="pt-termLabel">Term label (budget resets when this changes)</label>
              <input id="pt-termLabel" className="form-control" required maxLength={40} value={policy.termLabel}
                onChange={(e) => setPolicy({ ...policy, termLabel: e.target.value })} />
            </div>
            <button type="submit" className="btn-primary">Save policy</button>
          </form>
        )}
        <section className="card pt-section">
          <h2>Results · {results?.term || '—'}</h2>
          {!results ? <LoadingState label="Loading results" compact /> : (
            <div className="pt-stats">
              <div className="pt-stat"><strong>{results.hoursPaid}</strong>hours paid</div>
              <div className="pt-stat"><strong>{results.amountPaid} / {results.termBudget}</strong>EGP of budget used</div>
              <div className="pt-stat"><strong>{results.rewards}</strong>rewards issued</div>
              <div className="pt-stat">
                <strong>{results.averageImprovement === null ? '—' : `${results.averageImprovement > 0 ? '+' : ''}${results.averageImprovement}`}</strong>
                average improvement (points, {results.measuredPairings} pairings)
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
