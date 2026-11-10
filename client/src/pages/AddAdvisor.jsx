import { useEffect, useState, useCallback } from 'react';
import { addAdvisor, isGucEmail, lookupAdvisorByEmail, listAdvisors } from '../services/advisorService';
import AdvisorAdminTabs from '../components/advising/AdvisorAdminTabs';
import DataTable from '../components/common/DataTable';
import StatusChip from '../components/common/StatusChip';
import { EmptyState, LoadingSkeleton } from '../components/common/States';
import './forms.css';

const apiMessage = (error, fallback) => error.response?.data?.message || fallback;

const ADVISOR_COLUMNS = [
  { key: 'fullName', header: 'Name' },
  { key: 'email', header: 'Email' },
  { key: 'status', header: 'Status', render: () => <StatusChip tone="success">Active</StatusChip> },
];

export default function AddAdvisor() {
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
    document.title = 'Add advisor · GUC Schedule';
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
    <section className="page form-page">
      <AdvisorAdminTabs />

      <header className="page-header-container">
        <div className="page-title-group">
          <h1>Add advisor</h1>
          <p className="page-subtitle">
            Enter an advisor&apos;s GUC email. The matching full name is loaded before you confirm. New advisors are
            added; advisors removed earlier are re-activated.
          </p>
        </div>
      </header>

      <form onSubmit={onSubmit} className="form-stack" noValidate>
        <div className="field-stack">
          <label htmlFor="advisor-email">Advisor GUC email</label>
          <input
            id="advisor-email"
            type="email"
            className="form-control"
            autoComplete="off"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="firstname.lastname@guc.edu.eg"
            aria-invalid={Boolean(lookupError)}
          />
          {lookupState === 'loading' && <span className="field-hint" role="status">Looking up account…</span>}
          {lookupError && <span role="alert" className="form-error">{lookupError}</span>}
        </div>

        {/* Name preview and confirmation step */}
        {advisor && (
          <div className="form-note confirm-box">
            <p className="field-hint">Confirmation step: advisor found</p>
            <p className="confirm-name">{advisor.fullName}</p>
            <p className="field-hint">{advisor.email}</p>
            <p>
              {advisor.action === 'reactivate'
                ? 'This advisor was removed earlier. Confirming re-activates them; their previous activity history is kept.'
                : 'This advisor has not joined the advising system yet. Confirming adds them as an active advisor.'}{' '}
              No duplicate records are created.
            </p>
            <label className="check-pill">
              <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
              I confirm {advisor.action === 'reactivate' ? 're-activating' : 'adding'} {advisor.fullName} in active advising
            </label>
          </div>
        )}

        {submitError && <p role="alert" className="form-error">{submitError}</p>}
        {successMessage && <p role="status" className="form-success">✓ {successMessage}</p>}

        <div className="sticky-submit">
          <button type="submit" className="btn-primary" disabled={!advisor || !confirmed || submitting}>
            {submitting ? 'Adding…' : 'Add advisor'}
          </button>
        </div>
      </form>

      <section className="form-section" aria-labelledby="active-advisors-heading">
        <h2 id="active-advisors-heading">Active advisors ({advisors.length})</h2>
        {loadingAdvisors && advisors.length === 0 ? (
          <LoadingSkeleton lines={3} label="Loading active advisors" />
        ) : advisors.length === 0 ? (
          <EmptyState title="No active advisors found." />
        ) : (
          <DataTable columns={ADVISOR_COLUMNS} rows={advisors} getRowKey={(adv) => adv._id || adv.email} caption="Active advisors" pageSize={8} />
        )}
      </section>
    </section>
  );
}
