import { useEffect, useState, useCallback } from 'react';
import { useNavigate, NavLink } from 'react-router-dom';
import {
  isGucEmail,
  lookupAdvisorByEmail,
  removeAdvisor,
  listAdvisors,
} from '../services/advisorService';
import PageHero from '../components/common/PageHero';
import LoadingState from '../components/common/LoadingState';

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
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1.25rem' }}>
        <button
          type="button"
          onClick={() => navigate(-1)}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.4rem',
            padding: '0.45rem 0.85rem',
            borderRadius: 6,
            border: '1px solid #d9dde2',
            background: '#ffffff',
            color: '#3a4048',
            fontSize: '0.9rem',
            fontWeight: 500,
            cursor: 'pointer',
          }}
        >
          ← Back
        </button>

        <nav style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
          <NavLink
            to="/add-advisor"
            style={({ isActive }) => ({
              padding: '0.45rem 0.9rem',
              borderRadius: 6,
              fontSize: '0.9rem',
              fontWeight: 500,
              textDecoration: 'none',
              background: isActive ? 'var(--primary)' : 'var(--bg-surface-elevated)',
              color: isActive ? '#ffffff' : '#3a4048',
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

      <PageHero
        tone="danger"
        eyebrow="Coordinator"
        title="Remove advisor"
        subtitle="Confirm the advisor’s name before removal. Their advising history is retained."
      />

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
          border: '1px solid #d9dde2',
          boxShadow: '0 2px 8px rgba(0,0,0,0.04)',
        }}
      >
        <label style={{ display: 'grid', gap: '0.4rem', fontWeight: 500, color: '#111418' }}>
          Advisor GUC email
          <input
            type="email"
            autoComplete="off"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="firstname.lastname@guc.edu.eg"
            style={{
              padding: '0.65rem 0.8rem',
              border: lookupError ? '1px solid #c22f4a' : '1px solid #d9dde2',
              borderRadius: 8,
              fontSize: '0.95rem',
              outline: 'none',
            }}
          />
        </label>

        {lookupState === 'loading' && (
          <p className="muted" style={{ margin: 0, color: '#5a616b', fontSize: '0.9rem' }}>
            <LoadingState as="span" compact label="Looking up account" />
          </p>
        )}

        {lookupError && (
          <p role="alert" style={{ margin: 0, color: '#a8273f', fontSize: '0.9rem', fontWeight: 500 }}>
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
              background: '#fbecef',
              border: '1px solid #f1c3cc',
              borderRadius: 8,
            }}
          >
            <div>
              <span style={{ fontSize: '0.75rem', textTransform: 'uppercase', color: '#a8273f', fontWeight: 700, letterSpacing: '0.05em' }}>
                Confirmation step: Selected Advisor
              </span>
              <p style={{ margin: '0.25rem 0 0', fontSize: '1.1rem', fontWeight: 700, color: '#111418' }}>
                {advisor.fullName}
              </p>
              <span style={{ display: 'block', color: '#5a616b', fontSize: '0.9rem' }}>
                {advisor.email}
              </span>
            </div>

            <p style={{ margin: 0, fontSize: '0.85rem', color: '#a8273f', lineHeight: 1.4 }}>
              Removing this advisor will unassign their current students and revoke their advisor privileges. Their past schedule activity records will remain intact.
            </p>

            <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', fontSize: '0.9rem', fontWeight: 600, color: '#a8273f' }}>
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
            background: advisor && confirmed ? '#c22f4a' : '#a9b0b8',
            color: 'white',
            fontWeight: 600,
            cursor: advisor && confirmed && !submitting ? 'pointer' : 'not-allowed',
            transition: 'background-color 0.2s ease',
          }}
        >
          {submitting ? 'Removing…' : 'Remove advisor'}
        </button>

        {submitError && (
          <p role="alert" style={{ margin: 0, color: '#a8273f', fontSize: '0.9rem', fontWeight: 500 }}>
            {submitError}
          </p>
        )}

        {successMessage && (
          <p style={{ margin: 0, color: '#0f8a5f', fontSize: '0.95rem', fontWeight: 600, background: '#e7f4ee', padding: '0.65rem 0.85rem', borderRadius: 6 }}>
            {successMessage}
          </p>
        )}
      </form>

      {/* Active Advisor List (Updates automatically without manual refresh) */}
      <section style={{ marginTop: '2.5rem' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.75rem' }}>
          <h2 style={{ fontSize: '1.25rem', fontWeight: 700, color: '#111418' }}>
            Active advisors ({advisors.length})
          </h2>
          <button
            type="button"
            onClick={fetchAdvisors}
            disabled={loadingAdvisors}
            style={{
              padding: '0.35rem 0.65rem',
              borderRadius: 6,
              border: '1px solid #d9dde2',
              background: '#f7f8f9',
              fontSize: '0.85rem',
              color: '#3a4048',
              cursor: 'pointer',
            }}
          >
            {loadingAdvisors ? <LoadingState as="span" compact label="Refreshing advisor list" /> : 'Sync list'}
          </button>
        </div>

        {loadingAdvisors && advisors.length === 0 ? (
          <LoadingState as="p" label="Loading active advisors" />
        ) : advisors.length === 0 ? (
          <p style={{ color: '#5a616b', fontSize: '0.9rem' }}>No active advisors currently found.</p>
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
                  border: '1px solid #d9dde2',
                  borderRadius: 8,
                  boxShadow: '0 1px 3px rgba(0,0,0,0.03)',
                }}
              >
                <div>
                  <strong style={{ color: '#111418', fontSize: '0.95rem' }}>{adv.fullName}</strong>
                  <span style={{ display: 'block', color: '#5a616b', fontSize: '0.85rem' }}>{adv.email}</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                  <span
                    style={{
                      padding: '0.2rem 0.55rem',
                      borderRadius: 9999,
                      fontSize: '0.75rem',
                      fontWeight: 600,
                      background: '#e7f4ee',
                      color: '#0f8a5f',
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
                      border: '1px solid #f1c3cc',
                      background: '#fbecef',
                      color: '#c22f4a',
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
