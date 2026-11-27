import { useCallback, useEffect, useRef, useState } from 'react';
import LoadingState from '../components/common/LoadingState';
import { addAdvisor, isGucEmail, listAdvisors, lookupAdvisorByEmail, removeAdvisor } from '../services/advisorService';
import { AdvisorWorkspace, Directory } from './AdvisorManagement';
import PersonPicker, { advisorOption } from './PersonPicker';

const apiMessage = (error, fallback) => error?.response?.data?.message || fallback;
const matchesAdvisor = (advisor, term) =>
  [advisor.fullName, advisor.email].some(value => value?.toLocaleLowerCase().includes(term));

export default function AdvisorAccountTask({ task }) {
  const isRemoval = task === 'remove';
  const title = isRemoval ? 'Remove an advisor' : 'Add an advisor';
  const emailInput = useRef(null);
  const [email, setEmail] = useState('');
  const [lookup, setLookup] = useState({});
  const [confirmed, setConfirmed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [success, setSuccess] = useState('');
  const [advisors, setAdvisors] = useState([]);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState('');
  const activeAdvisors = isRemoval ? advisors : advisors.filter(entry => !['removed', 'pending'].includes(entry.advisingStatus));
  const candidates = isRemoval ? activeAdvisors : advisors.filter(entry => ['removed', 'pending'].includes(entry.advisingStatus));
  const advisor = lookup.advisor;
  const isReactivation = !isRemoval && advisor?.action === 'reactivate';

  const refresh = useCallback(async () => {
    setLoading(true);
    setListError('');
    try {
      const response = await (isRemoval ? listAdvisors() : listAdvisors(true));
      setAdvisors(response.data || []);
    } catch {
      setListError('Could not load active advisors.');
    } finally {
      setLoading(false);
    }
  }, [isRemoval]);

  useEffect(() => { refresh(); }, [refresh]);

  useEffect(() => {
    if (!isGucEmail(email)) return undefined;
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const { data } = await lookupAdvisorByEmail(email);
        if (cancelled) return;
        if (isRemoval && data.advisingStatus === 'removed') {
          setLookup({ error: 'This advisor has already been removed.' });
        } else if (!isRemoval && data.advisingStatus === 'active') {
          setLookup({ error: 'This advisor is already active.' });
        } else {
          setLookup({ advisor: data });
        }
      } catch (error) {
        if (!cancelled) setLookup({ error: apiMessage(error, 'Could not find this GUC account.') });
      }
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [email, isRemoval]);

  function changeEmail(value) {
    if (value === email) return;
    setEmail(value);
    setLookup(isGucEmail(value) ? { loading: true } : {});
    setConfirmed(false);
    setSubmitError('');
    setSuccess('');
  }

  async function submit(event) {
    event.preventDefault();
    if (!advisor || !confirmed || submitting) return;
    setSubmitting(true);
    setSubmitError('');
    setSuccess('');
    try {
      const response = await (isRemoval ? removeAdvisor(email) : addAdvisor(email));
      const name = response?.data?.fullName || advisor.fullName;
      const warning = response?.data?.mailWarning || response?.mailWarning;
      const result = isRemoval ? 'removed' : response?.data?.action === 'reactivate' ? 'reactivated' : 'added';
      const mailStatus = warning ? ' Their notification could not be sent.'
        : isRemoval ? ' They were notified by mail.' : '';
      changeEmail('');
      setSuccess(`${name} was ${result}.${mailStatus}`);
      if (isRemoval) {
        const removedEmail = email.trim().toLowerCase();
        setAdvisors(previous => previous.filter(entry => entry.email?.toLowerCase() !== removedEmail));
      }
      await refresh();
    } catch (error) {
      setSubmitError(apiMessage(error, `Could not ${isRemoval ? 'remove' : 'add'} this advisor.`));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AdvisorWorkspace task={task}>
      <section className="am-surface am-task" aria-labelledby="am-task-title">
        <div className="am-task-heading">
          <h2 id="am-task-title">{title}</h2>
          <p id="am-task-help">{isRemoval
            ? 'Find an active advisor and confirm the removal.'
            : 'Find an advisor account to add or reactivate.'}</p>
        </div>
        <form onSubmit={submit} className="am-task-form am-account-form">
          <PersonPicker id="advisor-lookup-email" inputRef={emailInput} label="Advisor" placeholder="Name or GUC email"
            options={advisor ? [] : candidates.map(advisorOption)} inputValue={email} onQueryChange={changeEmail}
            onSelect={option => changeEmail(option.detail)} loading={loading} disabled={submitting}
            hideEmpty={isGucEmail(email)} invalid={Boolean(lookup.error)}
            describedBy={lookup.error ? 'am-lookup-error' : 'am-task-help'} />
          {lookup.loading && <LoadingState as="p" compact label="Looking up account" />}
          {lookup.error && <p id="am-lookup-error" role="alert" className="am-error">{lookup.error}</p>}
          {advisor && (
            <div className={`am-review${isRemoval ? ' am-review-removal' : ''}`}>
              <div className="am-person" role="status">
                <strong>{advisor.fullName}</strong>
                <span>{advisor.email}</span>
              </div>
              {isRemoval && <p>Removal unassigns their current students and revokes advisor privileges. Advising history is retained.</p>}
              {isReactivation && <p>Reactivation restores advisor access and keeps their advising history.</p>}
              <label className="am-check">
                <input type="checkbox" checked={confirmed} disabled={submitting} onChange={event => setConfirmed(event.target.checked)} />
                {isRemoval ? `Confirm removal of ${advisor.fullName}` : isReactivation ? 'Confirm reactivation' : 'Confirm this account'}
              </label>
            </div>
          )}
          <button type="submit" className={`am-button am-account-submit ${isRemoval ? 'am-danger-button' : 'am-primary'}`}
            disabled={!advisor || !confirmed || submitting}>
            {submitting ? 'Saving…' : isRemoval ? 'Remove advisor' : isReactivation ? 'Reactivate advisor' : 'Add advisor'}
          </button>
          {submitError && <p role="alert" className="am-error">{submitError}</p>}
          {success && <p role="status" className="am-success">{success}</p>}
        </form>
      </section>

      <Directory title="Active advisors" entries={activeAdvisors} searchLabel="Search active advisors"
        placeholder="Name or email" matches={matchesAdvisor} loading={loading} error={listError}
        onRefresh={refresh} refreshDisabled={submitting}>
        {rows => (
          <ul className="am-roster">
            {rows.map(entry => (
              <li key={entry._id || entry.email} className={entry.email === email && isRemoval ? 'am-selected' : undefined}>
                <div className="am-person">
                  <strong>{entry.fullName || entry.email}</strong>
                  <span>{entry.email}</span>
                </div>
                {isRemoval && (
                  <button type="button" className="am-button am-row-button" disabled={submitting}
                    aria-label={`Select ${entry.fullName || entry.email} for removal`}
                    onClick={() => { changeEmail(entry.email); emailInput.current?.focus(); }}>
                    Select
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </Directory>
    </AdvisorWorkspace>
  );
}
