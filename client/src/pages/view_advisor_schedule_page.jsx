import { useEffect, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { advisingService } from '../services/view_advisor_schedule_service';
import { termService } from '../services/termService';

function formatTimeRanges(ranges = []) {
  return ranges
    .map(({ start, end }) => [start, end].filter(Boolean).join(' – '))
    .filter(Boolean)
    .join(', ');
}

function getErrorMessage(error) {
  if (error.response?.status === 401) {
    return 'The API requires an authenticated Advisor or Coordinator. Sign in after backend authentication is connected.';
  }

  if (error.response?.status === 403) {
    return 'This account does not have permission to view advising preferences.';
  }

  return error.response?.data?.message || error.message || 'Could not load advising preferences.';
}

// The term in progress, otherwise the next upcoming term, otherwise the most recent one.
function defaultTerm(terms) {
  const now = Date.now();
  const time = (value) => (value ? new Date(value).getTime() : NaN);
  return (
    terms.find((term) => time(term.dates?.termStart) <= now && now <= time(term.dates?.termEnd)) ||
    [...terms].reverse().find((term) => time(term.dates?.termStart) > now) ||
    terms[0] ||
    null
  );
}

const termLabel = (term) => [term?.season, term?.academicYear].filter(Boolean).join(' ');

export default function AdvisingPreferencesPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [terms, setTerms] = useState([]);
  const [activeTerm, setActiveTerm] = useState(null);
  const [termsLoading, setTermsLoading] = useState(true);
  const [termsError, setTermsError] = useState('');
  const [studentId, setStudentId] = useState(() => searchParams.get('studentId') || '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let isMounted = true;

    async function loadTerms() {
      try {
        // Terms come newest first
        const response = await termService.getTerms();
        const list = response.data || [];
        if (isMounted) {
          setTerms(list);
          const term = defaultTerm(list);
          if (term) {
            setActiveTerm(term);
          } else {
            setTermsError('No academic terms are available yet.');
          }
        }
      } catch (loadError) {
        if (isMounted) setTermsError(getErrorMessage(loadError));
      } finally {
        if (isMounted) setTermsLoading(false);
      }
    }

    loadTerms();
    return () => { isMounted = false; };
  }, []);

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');

    if (!studentId.trim() || !activeTerm?._id) {
      setError('Enter a student ID and choose an academic term.');
      return;
    }

    try {
      setLoading(true);
      const response = await advisingService.getStudentPreferences(studentId.trim(), activeTerm._id);
      navigate('/advising/preferences', {
        state: { result: { ...response.data, termLabel: termLabel(activeTerm) } },
      });
    } catch (loadError) {
      setError(getErrorMessage(loadError));
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="advising-preferences-page">
      <header className="page-header-container">
        <div className="page-title-group">
          <p className="eyebrow">Advising workspace · Student Schedule</p>
          <h1>Student scheduling preferences</h1>
          <p className="page-subtitle">
            Review an advising student’s latest submitted preferences while preparing a draft schedule.
          </p>
        </div>
      </header>

      <section className="card advising-preferences-search">
        <div>
          <h2>Find preferences</h2>
          <p className="muted">
            Preferences are guidance only and never override academic or scheduling rules.
          </p>
        </div>

        {termsError && <p className="advising-alert advising-alert-error" role="alert">{termsError}</p>}

        <form onSubmit={handleSubmit}>
          <div className="advising-preferences-fields">
            <div className="form-group">
              <label htmlFor="advising-term">Academic term</label>
              <select
                id="advising-term"
                className="form-control"
                value={activeTerm?._id || ''}
                onChange={(event) => setActiveTerm(terms.find((term) => term._id === event.target.value) || null)}
                disabled={termsLoading || terms.length === 0}
              >
                {terms.map((term) => (
                  <option key={term._id} value={term._id}>{termLabel(term)}</option>
                ))}
              </select>
            </div>
            <div className="form-group">
              <label htmlFor="advising-student-id">Student ID</label>
              <input
                id="advising-student-id"
                className="form-control"
                value={studentId}
                onChange={(event) => setStudentId(event.target.value)}
                placeholder="Enter the student's GUC student ID"
                autoComplete="off"
                required
              />
              <small className="muted">Use the student ID from the student record, not a preference record ID.</small>
            </div>
          </div>

          <button className="btn-primary" type="submit" disabled={loading || termsLoading || !activeTerm}>
            {loading ? 'Loading preferences…' : 'View preferences'}
          </button>
        </form>
      </section>

      {error && <p className="advising-alert advising-alert-error" role="alert">{error}</p>}

    </section>
  );
}

export function SchedulePreferencesPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const result = location.state?.result;

  if (!result) {
    return (
      <section className="advising-preferences-page">
        <p className="eyebrow">Advising workspace · Student Schedule</p>
        <h1>No student selected</h1>
        <p className="page-subtitle">Look up a student before viewing submitted preferences.</p>
        <button className="btn-secondary" type="button" onClick={() => navigate('/advising')}>
          Back to preference lookup
        </button>
      </section>
    );
  }

  return (
    <section className="advising-preferences-page">
      <header className="page-header-container">
        <div className="page-title-group">
          <p className="eyebrow">Advising workspace · Student Schedule</p>
          <h1>Student schedule preferences</h1>
          <p className="page-subtitle">
            Review these preferences while creating or updating the draft schedule.
          </p>
        </div>
        <button className="btn-secondary" type="button" onClick={() => navigate('/advising')}>
          Back to preference lookup
        </button>
      </header>

      <section className="card advising-preferences-result" aria-live="polite">
        <div className="advising-result-header">
          <div>
            <p className="eyebrow">
              {result.studentName ? `${result.studentName} · ` : ''}Student {result.studentId}
              {result.termLabel ? ` · ${result.termLabel}` : ''}
            </p>
            <h2>Submitted preferences</h2>
          </div>
          <span className={`badge ${result.preferences.length ? 'badge-active' : 'badge-upcoming'}`}>
            {result.preferences.length ? `${result.preferences.length} preferences` : 'None submitted'}
          </span>
        </div>

        <p className="muted">
          Last updated:{' '}
          {result.lastUpdatedAt
            ? new Date(result.lastUpdatedAt).toLocaleString()
            : 'No submission for this term'}
        </p>

        {result.preferences.length ? (
          <ol className="advising-preferences-list">
            {result.preferences.map((preference, index) => (
              <li key={`${preference.priority}-${index}`} className="advising-priority-group">
                <span className="advising-priority">Priority {preference.priority}</span>
                <dl className="advising-priority-details">
                  {preference.preferredDays?.length > 0 && (
                    <div><dt>Preferred days</dt><dd>{preference.preferredDays.join(', ')}</dd></div>
                  )}
                  {preference.avoidedDays?.length > 0 && (
                    <div><dt>Avoided days</dt><dd>{preference.avoidedDays.join(', ')}</dd></div>
                  )}
                  {preference.preferredTimeRanges?.length > 0 && (
                    <div><dt>Preferred times</dt><dd>{formatTimeRanges(preference.preferredTimeRanges)}</dd></div>
                  )}
                  {preference.avoidedTimeRanges?.length > 0 && (
                    <div><dt>Avoided times</dt><dd>{formatTimeRanges(preference.avoidedTimeRanges)}</dd></div>
                  )}
                  {preference.preferredGroups?.length > 0 && (
                    <div><dt>Preferred groups</dt><dd>{preference.preferredGroups.join(', ')}</dd></div>
                  )}
                  {preference.desiredDaysOff?.length > 0 && (
                    <div><dt>Desired days off</dt><dd>{preference.desiredDaysOff.join(', ')}</dd></div>
                  )}
                  {preference.note && (
                    <div><dt>Note</dt><dd>{preference.note}</dd></div>
                  )}
                </dl>
              </li>
            ))}
          </ol>
        ) : (
          <p className="advising-empty-state">
            This student has not submitted preferences for the active term. You can still continue creating the draft schedule.
          </p>
        )}

        <p className="advising-guidance">
          Consider these preferences when feasible. Mandatory courses, prerequisites, published offerings,
          capacity, timetable clashes, credit-hour limits, and approved extra-hour rules take precedence.
        </p>
      </section>
    </section>
  );
}
