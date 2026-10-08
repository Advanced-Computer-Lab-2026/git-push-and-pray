import { useEffect, useState } from 'react';
import { addAdvisor, isGucEmail, lookupAdvisorByEmail } from '../services/advisorService';

const apiMessage = (error, fallback) => error.response?.data?.message || fallback;

export default function AddAdvisor() {
  const [email, setEmail] = useState('');
  const [advisor, setAdvisor] = useState(null);
  const [lookupError, setLookupError] = useState('');
  const [lookupState, setLookupState] = useState('idle');
  const [submitError, setSubmitError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const trimmed = email.trim();
    setAdvisor(null);
    setSubmitError('');
    setSuccessMessage('');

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
        setAdvisor(response.data);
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
    if (!advisor) return;
    setSubmitting(true);
    setSubmitError('');
    setSuccessMessage('');
    try {
      const response = await addAdvisor(email);
      setSuccessMessage(`${response.data.fullName} is now an advisor.`);
      setAdvisor({ ...advisor, role: response.data.role });
    } catch (error) {
      setSubmitError(apiMessage(error, 'Could not add this advisor.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="page">
      <p className="eyebrow">Coordinator</p>
      <h1>Add advisor</h1>
      <p>Enter a GUC staff email. The matching full name is loaded before you confirm.</p>
      <form onSubmit={onSubmit} style={{ display: 'grid', gap: '1rem', marginTop: '1.5rem', maxWidth: 480 }}>
        <label style={{ display: 'grid', gap: '0.4rem' }}>
          Advisor GUC email
          <input
            type="email"
            autoComplete="off"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="firstname.lastname@guc.edu.eg"
            style={{ padding: '0.65rem 0.8rem', border: '1px solid #d5dee8', borderRadius: 8 }}
          />
        </label>
        {lookupState === 'loading' && <p className="muted" style={{ margin: 0, border: 0, padding: 0 }}>Looking up account…</p>}
        {lookupError && <p role="alert" style={{ margin: 0, color: '#9b1c1c' }}>{lookupError}</p>}
        {advisor && (
          <p style={{ margin: 0, padding: '0.75rem 1rem', background: '#f4f7fb', borderRadius: 8 }}>
            <strong>{advisor.fullName}</strong>
            <span style={{ display: 'block', color: '#627080', fontSize: '0.9rem' }}>{advisor.email}</span>
          </p>
        )}
        <button
          type="submit"
          disabled={!advisor || submitting}
          style={{
            width: 'fit-content',
            padding: '0.7rem 1.1rem',
            border: 0,
            borderRadius: 8,
            background: advisor ? '#073b6b' : '#9aa7b5',
            color: 'white',
            cursor: advisor ? 'pointer' : 'not-allowed',
          }}
        >
          {submitting ? 'Adding…' : 'Add advisor'}
        </button>
        {submitError && <p role="alert" style={{ margin: 0, color: '#9b1c1c' }}>{submitError}</p>}
        {successMessage && <p style={{ margin: 0, color: '#0f6a3c' }}>{successMessage}</p>}
      </form>
    </section>
  );
}
