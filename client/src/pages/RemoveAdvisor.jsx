import { useEffect, useState, useCallback } from 'react';
import { useNavigate, NavLink } from 'react-router-dom';
import {
  isGucEmail,
  lookupAdvisorByEmail,
  removeAdvisor,
  listAdvisors,
} from '../services/advisorService';

const apiMessage = (error, fallback) => error.response?.data?.message || fallback;

export default function RemoveAdvisor() {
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

  // Fetch active advisors list
  const fetchAdvisors = useCallback(async () => {
    try {
      setLoadingAdvisors(true);
      const res = await listAdvisors();
      setAdvisors(res.data || []);
    } catch {
      // Keep existing list on error
    } finally {
      setLoadingAdvisors(false);
    }
  }, []);

  useEffect(() => {
    fetchAdvisors();
  }, [fetchAdvisors]);

  // Handle email lookup with debounce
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
        if (candidate.advisingStatus === 'removed') {
          setAdvisor(null);
          setLookupError('This advisor has already been removed.');
          setLookupState('error');
          return;
        }
        setAdvisor(candidate);
        setLookupState('found');
      } catch (error) {
        if (controller.signal.aborted) return;
        setAdvisor(null);
        setLookupError(apiMessage(error, 'Could not find this GUC email.'));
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

    const removedEmail = email.trim().toLowerCase();
    const removedName = advisor.fullName;

    try {
      const response = await removeAdvisor(removedEmail);
      if (response?.data?.mailWarning || response?.mailWarning) {
        setSuccessMessage(`Advisor removed. Warning: notification mail could not be sent to ${removedName}.`);
      } else {
        setSuccessMessage(`Advisor removed. A notification mail was sent to ${removedName}.`);
      }
      setAdvisor(null);
      setEmail('');
      setConfirmed(false);

      // The advisor list updates without a manual refresh:
      // Instantly remove the advisor from local state and re-fetch to stay completely in sync
      setAdvisors((prev) => prev.filter((a) => a.email.toLowerCase() !== removedEmail));
      fetchAdvisors();
    } catch (error) {
      setSubmitError(apiMessage(error, 'Could not remove this advisor.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleSelectAdvisor = (advisorEmail) => {
    setEmail(advisorEmail);
    setSubmitError('');
    setSuccessMessage('');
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
              fontWeight: 500,
              textDecoration: 'none',
              background: isActive ? 'var(--primary)' : 'var(--bg-surface-elevated)',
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
              fontWeight: 600,
              textDecoration: 'none',
              background: isActive ? 'var(--primary)' : 'var(--bg-surface-elevated)',
              color: isActive ? '#ffffff' : 'var(--text-body)',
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
              background: isActive ? 'var(--primary)' : 'var(--bg-surface-elevated)',
              color: isActive ? '#ffffff' : 'var(--text-body)',
            })}
          >
            Assign Advisor
          </NavLink>
        </nav>
      </div>

      <p className="eyebrow" style={{ color: '#b91c1c', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '0.25rem' }}>
        Coordinator
      </p>
      <h1 style={{ fontSize: '1.85rem', fontWeight: 800, color: '#0f172a', marginBottom: '0.5rem' }}>
        Remove advisor
      </h1>
      <p style={{ color: '#475569', marginBottom: '1.5rem', lineHeight: 1.5 }}>
        Enter an advisor&apos;s GUC staff email. Verify their full name in the confirmation step before completing removal. Previous actions and schedule activity history remain intact.
      </p>

      {/* Removal Form */}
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

        {lookupState === 'loading' && (
          <p className="muted" style={{ margin: 0, color: '#64748b', fontSize: '0.9rem' }}>
            Looking up account…
          </p>
        )}

        {lookupError && (
          <p role="alert" style={{ margin: 0, color: '#9b1c1c', fontSize: '0.9rem', fontWeight: 500 }}>
            {lookupError}
          </p>
        )}

        {/* Confirmation Step showing Advisor's Full Name */}
        {advisor && (
          <div
            style={{
              display: 'grid',
              gap: '0.75rem',
              padding: '1rem',
              background: '#fef2f2',
              border: '1px solid #fecaca',
              borderRadius: 8,
            }}
          >
            <div>
              <span style={{ fontSize: '0.75rem', textTransform: 'uppercase', color: '#991b1b', fontWeight: 700, letterSpacing: '0.05em' }}>
                Confirmation step: Selected Advisor
              </span>
              <p style={{ margin: '0.25rem 0 0', fontSize: '1.1rem', fontWeight: 700, color: '#111827' }}>
                {advisor.fullName}
              </p>
              <span style={{ display: 'block', color: '#4b5563', fontSize: '0.9rem' }}>
                {advisor.email}
              </span>
            </div>

            <p style={{ margin: 0, fontSize: '0.85rem', color: '#7f1d1d', lineHeight: 1.4 }}>
              Removing this advisor will unassign their current students and revoke their advisor privileges. Their past schedule activity records will remain intact.
            </p>

            <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', fontSize: '0.9rem', fontWeight: 600, color: '#991b1b' }}>
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(e) => setConfirmed(e.target.checked)}
                style={{ width: 16, height: 16, cursor: 'pointer' }}
              />
              I confirm that I want to remove {advisor.fullName}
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
            background: advisor && confirmed ? '#b91c1c' : '#9aa7b5',
            color: 'white',
            fontWeight: 600,
            cursor: advisor && confirmed && !submitting ? 'pointer' : 'not-allowed',
            transition: 'background-color 0.2s ease',
          }}
        >
          {submitting ? 'Removing…' : 'Remove advisor'}
        </button>

        {submitError && (
          <p role="alert" style={{ margin: 0, color: '#9b1c1c', fontSize: '0.9rem', fontWeight: 500 }}>
            {submitError}
          </p>
        )}

        {successMessage && (
          <p style={{ margin: 0, color: '#0f6a3c', fontSize: '0.95rem', fontWeight: 600, background: '#ecfdf5', padding: '0.65rem 0.85rem', borderRadius: 6 }}>
            {successMessage}
          </p>
        )}
      </form>

      {/* Active Advisor List (Updates automatically without manual refresh) */}
      <section style={{ marginTop: '2.5rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.75rem' }}>
          <h2 style={{ fontSize: '1.25rem', fontWeight: 700, color: '#1e293b' }}>
            Active advisors ({advisors.length})
          </h2>
          <button
            type="button"
            onClick={fetchAdvisors}
            disabled={loadingAdvisors}
            style={{
              padding: '0.35rem 0.65rem',
              borderRadius: 6,
              border: '1px solid #cbd5e1',
              background: '#f8fafc',
              fontSize: '0.85rem',
              color: '#475569',
              cursor: 'pointer',
            }}
          >
            {loadingAdvisors ? 'Refreshing…' : 'Sync list'}
          </button>
        </div>

        {loadingAdvisors && advisors.length === 0 ? (
          <p style={{ color: '#64748b', fontSize: '0.9rem' }}>Loading active advisors…</p>
        ) : advisors.length === 0 ? (
          <p style={{ color: '#64748b', fontSize: '0.9rem' }}>No active advisors currently found.</p>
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
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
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
                  <button
                    type="button"
                    onClick={() => handleSelectAdvisor(adv.email)}
                    style={{
                      padding: '0.4rem 0.75rem',
                      borderRadius: 6,
                      border: '1px solid #fca5a5',
                      background: '#fff1f2',
                      color: '#b91c1c',
                      fontSize: '0.8rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    Select for removal
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </section>
  );
}
