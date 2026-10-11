import { useEffect, useState, useCallback } from 'react';
import { useNavigate, NavLink } from 'react-router-dom';
import { addAdvisor, isGucEmail, lookupAdvisorByEmail, listAdvisors } from '../services/advisorService';

const apiMessage = (error, fallback) => error.response?.data?.message || fallback;

export default function AddAdvisor() {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [advisor, setAdvisor] = useState(null);
  const [lookupError, setLookupError] = useState('');
  const [lookupState, setLookupState] = useState('idle');
  const [submitError, setSubmitError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [confirmed, setConfirmed] = useState(false);

  // Active advisors list
  const [advisors, setAdvisors] = useState([]);
  const [loadingAdvisors, setLoadingAdvisors] = useState(false);

  const fetchAdvisors = useCallback(async () => {
    try {
      setLoadingAdvisors(true);
      const res = await listAdvisors();
      setAdvisors(res.data || []);
    } catch {
      // Keep existing list
    } finally {
      setLoadingAdvisors(false);
    }
  }, []);

  useEffect(() => {
    fetchAdvisors();
  }, [fetchAdvisors]);

  useEffect(() => {
    const trimmed = email.trim();
    setAdvisor(null);
    setSubmitError('');
    setSuccessMessage('');
    setConfirmed(false);

    if (!trimmed) {
      setLookupError('');
      setLookupState('idle');
      return undefined;
    }

    if (!isGucEmail(trimmed)) {
      setLookupError('Enter a valid GUC email (e.g. name@guc.edu.eg or name@student.guc.edu.eg).');
      setLookupState('invalid');
      return undefined;
    }

    setLookupError('');
    setLookupState('loading');
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await lookupAdvisorByEmail(trimmed);
        if (controller.signal.aborted) return;
        const candidate = response.data;
        if (candidate.advisingStatus === 'active') {
          setAdvisor(null);
          setLookupError('This advisor is already active.');
          setLookupState('error');
          return;
        }
        setAdvisor(candidate);
        setLookupState('found');
      } catch (error) {
        if (controller.signal.aborted) return;
        setAdvisor(null);
        setLookupError(apiMessage(error, 'Could not find this GUC advisor email.'));
        setLookupState('error');
      }
    }, 350);

    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [email]);

  const onSubmit = async (event) => {
    event.preventDefault();
    if (!advisor || !confirmed) return;
    setSubmitting(true);
    setSubmitError('');
    setSuccessMessage('');
    try {
      const response = await addAdvisor(email);
      const advisorName = response.data?.fullName || advisor.fullName;
      const done = response.data?.action === 'reactivate' ? 'Advisor re-activated.' : 'Advisor added.';
      if (response.data?.mailWarning) {
        setSuccessMessage(`${done} Warning: notification mail could not be sent to ${advisorName}.`);
      } else {
        setSuccessMessage(`${done} A notification mail was sent to ${advisorName}.`);
      }
      setAdvisor(null);
      setEmail('');
      setConfirmed(false);
      fetchAdvisors();
    } catch (error) {
      setSubmitError(apiMessage(error, 'Could not add this advisor.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="page" style={{ padding: '2rem', maxWidth: 840, margin: '0 auto' }}>
      {/* Top Navigation & Back Button */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1.25rem' }}>
        <button
          type="button"
          onClick={() => navigate(-1)}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.4rem',
            padding: '0.45rem 0.85rem',
            borderRadius: 6,
            border: '1px solid #d5dee8',
            background: '#ffffff',
            color: '#334155',
            fontSize: '0.9rem',
            fontWeight: 500,
            cursor: 'pointer',
          }}
        >
          ← Back
        </button>

        <nav style={{ display: 'flex', gap: '0.5rem' }}>
          <NavLink
            to="/add-advisor"
            style={({ isActive }) => ({
              padding: '0.45rem 0.9rem',
              borderRadius: 6,
              fontSize: '0.9rem',
              fontWeight: 600,
              textDecoration: 'none',
              background: isActive ? '#073b6b' : '#f1f5f9',
              color: isActive ? '#ffffff' : '#475569',
            })}
          >
            Add Advisor
          </NavLink>
          <NavLink
            to="/remove-advisor"
            style={({ isActive }) => ({
              padding: '0.45rem 0.9rem',
              borderRadius: 6,
              fontSize: '0.9rem',
              fontWeight: 500,
              textDecoration: 'none',
              background: isActive ? '#b91c1c' : '#f1f5f9',
              color: isActive ? '#ffffff' : '#475569',
            })}
          >
            Remove Advisor
          </NavLink>
          <NavLink
            to="/assign-advisor"
            style={({ isActive }) => ({
              padding: '0.45rem 0.9rem',
              borderRadius: 6,
              fontSize: '0.9rem',
              fontWeight: 500,
              textDecoration: 'none',
              background: isActive ? '#2196F3' : '#f1f5f9',
              color: isActive ? '#ffffff' : '#475569',
            })}
          >
            Assign Advisor
          </NavLink>
        </nav>
      </div>

      <p className="eyebrow" style={{ color: '#073b6b', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '0.25rem' }}>
        Coordinator
      </p>
      <h1 style={{ fontSize: '1.85rem', fontWeight: 800, color: '#0f172a', marginBottom: '0.5rem' }}>
        Add advisor
      </h1>
      <p style={{ color: '#475569', marginBottom: '1.5rem', lineHeight: 1.5 }}>
        Enter an advisor's GUC email. The matching full name is loaded before you confirm. New advisors are
        added; advisors removed earlier are re-activated.
      </p>

      <form
        onSubmit={onSubmit}
        style={{
          display: 'grid',
          gap: '1.2rem',
          maxWidth: 520,
          background: '#ffffff',
          padding: '1.5rem',
          borderRadius: 12,
          border: '1px solid #e2e8f0',
          boxShadow: '0 2px 8px rgba(0,0,0,0.04)',
        }}
      >
        <label style={{ display: 'grid', gap: '0.4rem', fontWeight: 500, color: '#1e293b' }}>
          Advisor GUC email
          <input
            type="email"
            autoComplete="off"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="firstname.lastname@guc.edu.eg"
            style={{
              padding: '0.65rem 0.8rem',
              border: lookupError ? '1px solid #ef4444' : '1px solid #cbd5e1',
              borderRadius: 8,
              fontSize: '0.95rem',
              outline: 'none',
            }}
          />
        </label>
        {lookupState === 'loading' && <p className="muted" style={{ margin: 0, color: '#64748b', fontSize: '0.9rem' }}>Looking up account…</p>}
        {lookupError && <p role="alert" style={{ margin: 0, color: '#9b1c1c', fontSize: '0.9rem', fontWeight: 500 }}>{lookupError}</p>}
        {/* Name Preview & Confirmation Step */}
        {advisor && (
          <div
            style={{
              display: 'grid',
              gap: '0.75rem',
              padding: '1rem',
              background: '#eff6ff',
              border: '1px solid #bfdbfe',
              borderRadius: 8,
            }}
          >
            <div>
              <span style={{ fontSize: '0.75rem', textTransform: 'uppercase', color: '#1e40af', fontWeight: 700, letterSpacing: '0.05em' }}>
                Confirmation step: Advisor Found
              </span>
              <p style={{ margin: '0.25rem 0 0', fontSize: '1.1rem', fontWeight: 700, color: '#0f172a' }}>
                {advisor.fullName}
              </p>
              <span style={{ display: 'block', color: '#475569', fontSize: '0.9rem' }}>
                {advisor.email}
              </span>
            </div>

            <p style={{ margin: 0, fontSize: '0.85rem', color: '#1e3a8a', lineHeight: 1.4 }}>
              {advisor.action === 'reactivate'
                ? 'This advisor was removed earlier. Confirming re-activates them; their previous activity history is kept.'
                : 'This advisor has not joined the advising system yet. Confirming adds them as an active advisor.'}{' '}
              No duplicate records are created.
            </p>

            <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', fontSize: '0.9rem', fontWeight: 600, color: '#1e40af' }}>
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(e) => setConfirmed(e.target.checked)}
                style={{ width: 16, height: 16, cursor: 'pointer' }}
              />
              I confirm {advisor.action === 'reactivate' ? 're-activating' : 'adding'} {advisor.fullName} in active advising
            </label>
          </div>
        )}
        <button
          type="submit"
          disabled={!advisor || !confirmed || submitting}
          style={{
            width: 'fit-content',
            padding: '0.7rem 1.25rem',
            border: 0,
            borderRadius: 8,
            background: advisor && confirmed ? '#073b6b' : '#9aa7b5',
            color: 'white',
            fontWeight: 600,
            cursor: advisor && confirmed && !submitting ? 'pointer' : 'not-allowed',
          }}
        >
          {submitting ? 'Adding…' : 'Add advisor'}
        </button>
        {submitError && <p role="alert" style={{ margin: 0, color: '#9b1c1c', fontSize: '0.9rem', fontWeight: 500 }}>{submitError}</p>}
        {successMessage && <p style={{ margin: 0, color: '#0f6a3c', fontSize: '0.95rem', fontWeight: 600, background: '#ecfdf5', padding: '0.65rem 0.85rem', borderRadius: 6 }}>✓ {successMessage}</p>}
      </form>

      {/* Active Advisor List */}
      <section style={{ marginTop: '2.5rem' }}>
        <h2 style={{ fontSize: '1.25rem', fontWeight: 700, color: '#1e293b', marginBottom: '0.75rem' }}>
          Active advisors ({advisors.length})
        </h2>
        {loadingAdvisors && advisors.length === 0 ? (
          <p style={{ color: '#64748b', fontSize: '0.9rem' }}>Loading active advisors…</p>
        ) : advisors.length === 0 ? (
          <p style={{ color: '#64748b', fontSize: '0.9rem' }}>No active advisors found.</p>
        ) : (
          <div style={{ display: 'grid', gap: '0.75rem' }}>
            {advisors.map((adv) => (
              <div
                key={adv._id || adv.email}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '0.85rem 1rem',
                  background: '#ffffff',
                  border: '1px solid #e2e8f0',
                  borderRadius: 8,
                  boxShadow: '0 1px 3px rgba(0,0,0,0.03)',
                }}
              >
                <div>
                  <strong style={{ color: '#0f172a', fontSize: '0.95rem' }}>{adv.fullName}</strong>
                  <span style={{ display: 'block', color: '#64748b', fontSize: '0.85rem' }}>{adv.email}</span>
                </div>
                <span
                  style={{
                    padding: '0.2rem 0.55rem',
                    borderRadius: 9999,
                    fontSize: '0.75rem',
                    fontWeight: 600,
                    background: '#dcfce7',
                    color: '#15803d',
                  }}
                >
                  Active
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </section>
  );
}
