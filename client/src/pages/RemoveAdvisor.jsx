import { useEffect, useState, useCallback } from 'react';
import {
  isGucEmail,
  lookupAdvisorByEmail,
  removeAdvisor,
  listAdvisors,
} from '../services/advisorService';
import AdvisorAdminTabs from '../components/advising/AdvisorAdminTabs';
import DataTable from '../components/common/DataTable';
import StatusChip from '../components/common/StatusChip';
import { EmptyState, LoadingSkeleton } from '../components/common/States';
import './forms.css';

const apiMessage = (error, fallback) => error.response?.data?.message || fallback;

export default function RemoveAdvisor() {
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
    document.title = 'Remove advisor · GUC Schedule';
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

  const columns = [
    { key: 'fullName', header: 'Name' },
    { key: 'email', header: 'Email' },
    { key: 'status', header: 'Status', render: () => <StatusChip tone="success">Active</StatusChip> },
    {
      key: 'action',
      header: 'Action',
      render: (adv) => (
        <button type="button" className="btn-secondary btn-sm" onClick={() => handleSelectAdvisor(adv.email)}>
          Select for removal
        </button>
      ),
    },
  ];

  return (
    <section className="page form-page">
      <AdvisorAdminTabs />

      <header className="page-header-container">
        <div className="page-title-group">
          <h1>Remove advisor</h1>
          <p className="page-subtitle">
            Enter an advisor&apos;s GUC staff email, or pick one from the list below. Verify their full name in the
            confirmation step before completing removal. Previous actions and schedule activity history remain intact.
          </p>
        </div>
      </header>

      {/* Removal form */}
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

        {/* Confirmation step showing the advisor's full name */}
        {advisor && (
          <div className="form-note confirm-box is-danger">
            <p className="field-hint">Confirmation step: selected advisor</p>
            <p className="confirm-name">{advisor.fullName}</p>
            <p className="field-hint">{advisor.email}</p>
            <p>
              Removing this advisor will unassign their current students and revoke their advisor privileges. Their past
              schedule activity records will remain intact.
            </p>
            <label className="check-pill">
              <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
              I confirm that I want to remove {advisor.fullName}
            </label>
          </div>
        )}

        {submitError && <p role="alert" className="form-error">{submitError}</p>}
        {successMessage && <p role="status" className="form-success">✓ {successMessage}</p>}

        <div className="sticky-submit">
          <button type="submit" className="btn-danger" disabled={!advisor || !confirmed || submitting}>
            {submitting ? 'Removing…' : 'Remove advisor'}
          </button>
        </div>
      </form>

      {/* Active advisor list (updates without a manual refresh) */}
      <section className="form-section" aria-labelledby="active-advisors-heading">
        <div className="section-head">
          <h2 id="active-advisors-heading">Active advisors ({advisors.length})</h2>
          <button type="button" className="btn-ghost" onClick={fetchAdvisors} disabled={loadingAdvisors}>
            {loadingAdvisors ? 'Refreshing…' : '↻ Sync list'}
          </button>
        </div>
        {loadingAdvisors && advisors.length === 0 ? (
          <LoadingSkeleton lines={3} label="Loading active advisors" />
        ) : advisors.length === 0 ? (
          <EmptyState title="No active advisors currently found." />
        ) : (
          <DataTable columns={columns} rows={advisors} getRowKey={(adv) => adv._id || adv.email} caption="Active advisors" pageSize={8} />
        )}
      </section>
    </section>
  );
}
