import { useEffect, useState } from 'react';
import { advisingService } from '../services/view_advisor_schedule_service';
import { termService } from '../services/termService';

const preferenceLabels = {
  'preferred-day': 'Preferred day',
  'avoided-day': 'Avoided day',
  'preferred-time-range': 'Preferred time',
  'avoided-time-range': 'Avoided time',
  'preferred-group': 'Preferred group',
  'day-off': 'Desired day off',
};

function describePreference(preference) {
  const details = [];

  if (preference.day) details.push(preference.day);
  if (preference.timeRange?.start || preference.timeRange?.end) {
    details.push(
      [preference.timeRange.start, preference.timeRange.end]
        .filter(Boolean)
        .join(' – ')
    );
  }
  if (preference.group) details.push(`Group ${preference.group}`);

  return details.join(' · ') || 'No additional details';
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

export default function AdvisingPreferencesPage() {
  const [terms, setTerms] = useState([]);
  const [termsLoading, setTermsLoading] = useState(true);
  const [termsError, setTermsError] = useState('');
  const [studentId, setStudentId] = useState('');
  const [termId, setTermId] = useState('');
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let isMounted = true;

    async function loadTerms() {
      try {
        const response = await termService.getTerms();
        if (isMounted) setTerms(response.data || []);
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
    setResult(null);

    if (!studentId.trim() || !termId) {
      setError('Enter a student ID and select an academic term.');
      return;
    }

    try {
      setLoading(true);
      const response = await advisingService.getStudentPreferences(studentId.trim(), termId);
      setResult(response.data);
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
          <p className="eyebrow">Advising workspace · Requirement 58</p>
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
              <label htmlFor="advising-student-id">Student ID</label>
              <input
                id="advising-student-id"
                className="form-control"
                value={studentId}
                onChange={(event) => setStudentId(event.target.value)}
                placeholder="Enter GUC student ID or profile ID"
                autoComplete="off"
                required
              />
              <small className="muted">Use the ID shown in the student record.</small>
            </div>

            <div className="form-group">
              <label htmlFor="advising-term">Academic term</label>
              <select
                id="advising-term"
                className="form-control"
                value={termId}
                onChange={(event) => setTermId(event.target.value)}
                required
                disabled={termsLoading || terms.length === 0}
              >
                <option value="">
                  {termsLoading ? 'Loading terms…' : terms.length ? 'Select a term' : 'No terms available'}
                </option>
                {terms.map((term) => (
                  <option key={term._id} value={term._id}>
                    {term.season} {term.academicYear}
                  </option>
                ))}
              </select>
              <small className="muted">Terms are loaded from the academic terms API.</small>
            </div>
          </div>

          <button className="btn-primary" type="submit" disabled={loading || termsLoading || terms.length === 0}>
            {loading ? 'Loading preferences…' : 'View preferences'}
          </button>
        </form>
      </section>

      {error && <p className="advising-alert advising-alert-error" role="alert">{error}</p>}

      {result && (
        <section className="card advising-preferences-result" aria-live="polite">
          <div className="advising-result-header">
            <div>
              <p className="eyebrow">Student {result.studentId}</p>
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
                <li key={`${preference.priority}-${preference.type}-${index}`}>
                  <span className="advising-priority">Priority {preference.priority}</span>
                  <div>
                    <strong>{preferenceLabels[preference.type] || preference.type}</strong>
                    <p className="muted">{describePreference(preference)}</p>
                  </div>
                </li>
              ))}
            </ol>
          ) : (
            <p className="advising-empty-state">
              This student has not submitted preferences for the selected term. You can still continue creating the draft schedule.
            </p>
          )}

          {result.note && (
            <div className="advising-note">
              <strong>Student note</strong>
              <p>{result.note}</p>
            </div>
          )}

          <p className="advising-guidance">
            Consider these preferences when feasible. Mandatory courses, prerequisites, published offerings,
            capacity, timetable clashes, credit-hour limits, and approved extra-hour rules take precedence.
          </p>
        </section>
      )}
    </section>
  );
}
