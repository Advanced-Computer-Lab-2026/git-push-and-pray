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
import { CATEGORIES, TYPES, categoryLabel, formatPeriod, formatReward, isVolunteer, signupStatus } from './opportunityFormat';
import './Opportunities.css';

const placesText = (placesLeft) => {
  if (placesLeft === null) return 'No limit';
  return placesLeft === 0 ? 'Full' : `${placesLeft} left`;
};

function OpportunityCard({ opportunity, busy, onSignUp }) {
  const { title, department, category, description, commitment, durationLabel, placesLeft, signedUp } = opportunity;
  const volunteer = isVolunteer(opportunity);
  const full = placesLeft === 0;
  let action = 'Sign up';
  if (signedUp) action = 'Signed up';
  else if (full) action = 'No places left';

  return (
    <article className="card opp-card" aria-label={title}>
      <div className="opp-card-head">
        <div className="opp-badges">
          <Badge variant="elective">{categoryLabel(category)}</Badge>
          <Badge variant={volunteer ? 'upcoming' : 'core'}>{volunteer ? 'Volunteer' : 'Paid'}</Badge>
        </div>
        <h3>{title}</h3>
        <p className="opp-muted">{department}</p>
      </div>
      <p className="opp-description">{description}</p>
      <dl className="opp-facts">
        <div><dt>Duration</dt><dd>{durationLabel}<span>{formatPeriod(opportunity)}</span></dd></div>
        <div><dt>Pay</dt><dd>{formatReward(opportunity)}</dd></div>
        <div><dt>Places</dt><dd>{placesText(placesLeft)}</dd></div>
        {commitment && <div className="is-wide"><dt>Commitment</dt><dd>{commitment}</dd></div>}
      </dl>
      <p className="opp-terms">
        <strong>Certificate:</strong> awarded when you complete the full duration. You can opt out at any time, but then there is no certificate.
      </p>
      <button type="button" className="btn-primary" disabled={busy || signedUp || full} onClick={() => onSignUp(opportunity)}
        aria-label={`${action}: ${title}`}>
        {action}
      </button>
    </article>
  );
}

function SignupRow({ signup, onOptOut, onDownload }) {
  const { opportunity, status } = signup;
  const badge = signupStatus(signup);
  return (
    <li className="opp-signup">
      <div className="opp-signup-text">
        <strong>{opportunity.title}</strong>
        <span className="opp-muted">
          {opportunity.department} · {opportunity.durationLabel}, {formatPeriod(opportunity)} · {formatReward(opportunity)}
        </span>
        {status === 'active' && opportunity.hasEnded && (
          <span className="opp-muted">The duration is over. Your certificate appears here once the administrator confirms it.</span>
        )}
      </div>
      <Badge variant={badge.variant}>{badge.label}</Badge>
      {status === 'active' && (
        <button type="button" className="opp-quiet-btn" onClick={() => onOptOut(signup)}
          aria-label={`Opt out of ${opportunity.title}`}>Opt out</button>
      )}
      {status === 'completed' && (
        <button type="button" className="btn-primary btn-sm" onClick={() => onDownload(signup)}
          aria-label={`Download certificate for ${opportunity.title}`}>Download certificate</button>
      )}
    </li>
  );
}

export default function OpportunitiesPage() {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [type, setType] = useState('');
  const [busy, setBusy] = useState(false);
  const [leaving, setLeaving] = useState(null);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const q = useDebounced(search.trim());
  const open = usePagedList(
    (page) => opportunityApi.open({ q, category: category || undefined, type: type || undefined, page }),
    [q, category, type],
  );
  const mine = usePagedList((page) => opportunityApi.mySignups(page));

  const run = async (action, message) => {
    setBusy(true);
    setError('');
    try {
      await action();
      if (message) setToast(message);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const signUp = (opportunity) => run(async () => {
    try {
      await opportunityApi.signUp(opportunity._id);
    } finally {
      // After a refusal too: the list was out of date, for example the last place just went.
      open.refresh();
      mine.refresh(1);
    }
  }, `You are signed up for ${opportunity.title}. We emailed you: an interview is required before your place is confirmed.`);

  const optOut = async () => {
    await run(async () => {
      await opportunityApi.optOut(leaving._id);
      open.refresh();
      mine.refresh();
    }, `You opted out of ${leaving.opportunity.title}.`);
    setLeaving(null);
  };

  return (
    <div className="page opp-page">
      <PageHero
        eyebrow="Campus work"
        motif={<OpportunityCompass />}
        title="Opportunities"
        subtitle="Paid work and unpaid volunteering around campus, open to every student. Complete the full duration to earn a certificate."
      />
      <SuccessToast message={toast} onDismiss={() => setToast('')} />
      {error && <p className="opp-error" role="alert">{error}</p>}

      <section className="card opp-section" aria-labelledby="opp-mine-title">
        <h2 id="opp-mine-title">My sign-ups</h2>
        {mine.loading && !mine.items.length && <LoadingState label="Loading your sign-ups" compact />}
        {mine.error && <p className="opp-error" role="alert">{mine.error}</p>}
        {!mine.loading && !mine.error && mine.items.length === 0 && (
          <p className="opp-muted">You have not signed up for anything yet. Pick an opportunity below.</p>
        )}
        {mine.items.length > 0 && (
          <ul className="opp-signups">
            {mine.items.map((signup) => (
              <SignupRow key={signup._id} signup={signup} onOptOut={setLeaving}
                onDownload={() => run(() => opportunityApi.downloadCertificate(signup._id))} />
            ))}
          </ul>
        )}
        {mine.totalPages > 1 && <ExtraHoursPagination page={mine.page} totalPages={mine.totalPages} onPageChange={mine.setPage} />}
      </section>

      <section className="opp-section" aria-labelledby="opp-open-title">
        <h2 id="opp-open-title">Open opportunities</h2>
        <div className="opp-filters">
          <SearchField id="opp-search" label="Search" placeholder="Title, department or keyword" value={search} onChange={setSearch} />
          <div className="filter-field">
            <label htmlFor="opp-category">Category</label>
            <select id="opp-category" className="filter-control" value={category} onChange={(event) => setCategory(event.target.value)}>
              <option value="">All categories</option>
              {CATEGORIES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
            </select>
          </div>
          <div className="filter-field">
            <label htmlFor="opp-type">Type</label>
            <select id="opp-type" className="filter-control" value={type} onChange={(event) => setType(event.target.value)}>
              <option value="">Paid and volunteer</option>
              {TYPES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
            </select>
          </div>
        </div>
        {open.loading && !open.items.length && <LoadingState label="Loading opportunities" />}
        {open.error && <p className="opp-error" role="alert">{open.error}</p>}
        {!open.loading && !open.error && open.items.length === 0 && (
          <p className="card opp-muted">
            {q || category || type ? 'No open opportunities match your search.' : 'There are no open opportunities right now. Check back soon.'}
          </p>
        )}
        <div className="cards-grid opp-grid">
          {open.items.map((opportunity) => (
            <OpportunityCard key={opportunity._id} opportunity={opportunity} busy={busy} onSignUp={signUp} />
          ))}
        </div>
        {open.totalPages > 1 && <ExtraHoursPagination page={open.page} totalPages={open.totalPages} onPageChange={open.setPage} />}
      </section>

      <Modal
        isOpen={Boolean(leaving)}
        onClose={() => setLeaving(null)}
        title="Opt out of this opportunity?"
        footer={(
          <>
            <button type="button" className="btn-secondary" disabled={busy} onClick={() => setLeaving(null)}>Stay signed up</button>
            <button type="button" className="btn-danger" disabled={busy} onClick={optOut}>Opt out</button>
          </>
        )}
      >
        <p>
          You will leave <strong>{leaving?.opportunity.title}</strong> and free your place. You will not get a certificate for it.
          {leaving?.opportunity.hasStarted
            ? ' It has already started, so you cannot sign up for it again.'
            : ' You can sign up again before it starts if there is still a place.'}
        </p>
      </Modal>
    </div>
  );
}
