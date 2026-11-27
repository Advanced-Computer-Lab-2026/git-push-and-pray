import { useCallback, useEffect, useState } from 'react';
import { getMyAdvisor } from '../../services/studentService';
import LoadingState from '../common/LoadingState';
import './MyAdvisorCard.css';

/**
 * Req 15: the logged-in advising student's assigned advisor (full name and GUC email).
 * A student whose advisor was removed (Req 12) has no current advisor.
 */
export default function MyAdvisorCard() {
  const [advisor, setAdvisor] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await getMyAdvisor();
      setAdvisor(response?.data?.advisor ?? null);
    } catch (loadError) {
      setAdvisor(null);
      setError(loadError?.response?.data?.message || 'Could not load your assigned advisor.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <section className="card my-advisor-card" aria-labelledby="my-advisor-heading" aria-live="polite">
      <p className="eyebrow">Assigned Academic Advisor</p>
      <h2 id="my-advisor-heading">My assigned advisor</h2>

      {loading && <LoadingState as="p" compact className="muted" label="Loading your advisor" />}

      {!loading && error && (
        <div className="my-advisor-error" role="alert">
          <span>{error}</span>
          <button type="button" className="btn-secondary btn-sm" onClick={load}>
            Try again
          </button>
        </div>
      )}

      {!loading && !error && !advisor && (
        <p className="my-advisor-empty">No advisor has been assigned to you yet.</p>
      )}

      {!loading && !error && advisor && (
        <dl className="my-advisor-details">
          <div>
            <dt>Full name</dt>
            <dd>{advisor.fullName}</dd>
          </div>
          <div>
            <dt>GUC email</dt>
            <dd>
              <a href={`mailto:${advisor.email}`}>{advisor.email}</a>
            </dd>
          </div>
        </dl>
      )}
    </section>
  );
}
