import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom';
import AutoBuilderCalendar from '../components/advising/AutoBuilderCalendar';
import LoadingState from '../components/common/LoadingState';
import PageHero from '../components/common/PageHero';
import {
  acceptAutoSchedule,
  moveAutoScheduleSlot,
  proposeAutoSchedule,
} from '../services/autoBuilderService';
import './AutoBuilderPage.css';

const PREF_STATUS = {
  satisfied: { icon: '✓', label: 'Satisfied' },
  partly: { icon: '◐', label: 'Partly' },
  not_satisfied: { icon: '✕', label: 'Not satisfied' },
};

export default function AutoBuilderPage() {
  const { studentId } = useParams();
  const location = useLocation();
  const [params] = useSearchParams();
  const termId = params.get('termId');
  const termSearch = termId ? `?termId=${encodeURIComponent(termId)}` : '';

  const [includeSuggestedCourses, setIncludeSuggestedCourses] = useState(false);
  const [excludedSignatures, setExcludedSignatures] = useState([]);
  const [proposal, setProposal] = useState(null);
  const [loading, setLoading] = useState(true);
  const [moving, setMoving] = useState(false);
  const [accepting, setAccepting] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [error, setError] = useState('');

  const backTarget = location.state?.back?.to || `/draft-courses/${studentId}${termSearch}`;
  const backLabel = location.state?.back?.label || '← Back to draft courses';

  const runPropose = useCallback(
    async ({ suggest = includeSuggestedCourses, exclude = [], randomize = false } = {}) => {
      if (!studentId) return;
      setLoading(true);
      setError('');
      setAccepted(false);
      try {
        const result = await proposeAutoSchedule(studentId, {
          termId,
          includeSuggestedCourses: suggest,
          excludedSignatures: exclude,
          randomizeTieBreaks: randomize,
        });
        setProposal(result);
      } catch (err) {
        setProposal(null);
        setError(err.message || 'Could not generate a schedule proposal.');
      } finally {
        setLoading(false);
      }
    },
    [includeSuggestedCourses, studentId, termId],
  );

  useEffect(() => {
    setExcludedSignatures([]);
    runPropose({ suggest: includeSuggestedCourses, exclude: [], randomize: false });
  }, [includeSuggestedCourses, runPropose]);

  const handleRegenerate = () => {
    const nextExcluded = proposal?.signature
      ? [...new Set([...excludedSignatures, proposal.signature])]
      : excludedSignatures;
    setExcludedSignatures(nextExcluded);
    runPropose({ suggest: includeSuggestedCourses, exclude: nextExcluded, randomize: true });
  };

  const handleAccept = async () => {
    if (!proposal?.proposalId || accepted) return;
    setAccepting(true);
    setError('');
    try {
      await acceptAutoSchedule(studentId, proposal.proposalId);
      setAccepted(true);
    } catch (err) {
      setError(err.message || 'Could not accept proposal.');
    } finally {
      setAccepting(false);
    }
  };

  const handleMoveSlot = async ({ offeringId, componentType, targetSlotId }) => {
    if (!proposal?.proposalId || accepted) return;
    setMoving(true);
    setError('');
    try {
      const updated = await moveAutoScheduleSlot(studentId, {
        proposalId: proposal.proposalId,
        offeringId,
        componentType,
        targetSlotId,
      });
      setProposal(updated);
    } catch (err) {
      setError(err.message || 'Could not move slot.');
    } finally {
      setMoving(false);
    }
  };

  const hasSlots = Boolean(proposal?.assignments?.some((a) => a.slots?.length > 0));
  const subtitle = proposal?.student
    ? `${proposal.student.fullName} (${proposal.student.studentId})${proposal.term?.label ? ` · ${proposal.term.label}` : ''}`
    : 'Generate an optimal clash-free schedule from student preferences and drag slots to adjust.';

  return (
    <div className="ab-page">
      <div className="ab-page-toprow">
        <Link to={backTarget} className="btn-secondary btn-sm">
          {backLabel}
        </Link>
        <div className="ab-top-meta">
          <Link to={`/slot-management/${studentId}${termSearch}`} className="btn-secondary btn-sm">
            Manage slots
          </Link>
          <Link to={`/schedule-validation/${studentId}${termSearch}`} className="btn-secondary btn-sm">
            Validate &amp; status
          </Link>
        </div>
      </div>

      <PageHero
        eyebrow="Scheduling"
        iconPath="/slot-management/schedule"
        title="Smart Schedule Auto-Builder"
        subtitle={subtitle}
        actions={(
          <>
            <button
              type="button"
              className="btn-secondary"
              onClick={handleRegenerate}
              disabled={loading || accepting || moving}
            >
              {loading ? 'Generating…' : 'Regenerate'}
            </button>
            <button
              type="button"
              className="btn-primary"
              onClick={handleAccept}
              disabled={loading || moving || accepting || accepted || !proposal?.proposalId || !hasSlots}
            >
              {accepted ? 'Saved to draft ✓' : accepting ? 'Saving draft…' : 'Accept & save draft'}
            </button>
          </>
        )}
      />

      <div className="ab-top-controls">
        <label className="ab-suggest-toggle">
          <input
            type="checkbox"
            checked={includeSuggestedCourses}
            disabled={loading || accepting}
            onChange={(e) => {
              setExcludedSignatures([]);
              setIncludeSuggestedCourses(e.target.checked);
            }}
          />
          Also suggest additional eligible courses up to credit-hour allowance
        </label>
        {proposal && (
          <div className="ab-top-meta">
            <span className="ab-hours-pill">
              {proposal.totalCreditHours} / {proposal.maxAllowedHours} credit hours
            </span>
          </div>
        )}
      </div>

      {accepted && (
        <div className="ab-saved-banner" role="status">
          <span>Auto-built schedule saved to {proposal?.student?.fullName || 'student'}&apos;s draft.</span>
          <div className="ab-saved-links">
            <Link to={`/slot-management/${studentId}${termSearch}`} className="btn-secondary btn-sm">
              Open Manage slots
            </Link>
            <Link to={`/draft-courses/${studentId}${termSearch}`} className="btn-secondary btn-sm">
              Back to draft courses
            </Link>
          </div>
        </div>
      )}

      {loading && <LoadingState label="Searching clash-free slot combinations" />}

      {error && (
        <div className="alert error" role="alert">
          {error}
        </div>
      )}

      {!loading && proposal && (
        <>
          {proposal.warnings?.length > 0 && (
            <div className="ab-warnings" role="status">
              <strong>{proposal.complete ? 'Notices' : 'Partial schedule — unresolved conflicts'}</strong>
              <ul>
                {proposal.warnings.map((w, idx) => (
                  <li key={idx}>{w}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="ab-overview-grid">
            <div className="ab-gauge-card">
              <span className="ab-metrics-meta" style={{ fontWeight: 700, textTransform: 'uppercase' }}>
                Preference match
              </span>
              <span className="ab-gauge-value">{proposal.matchScore}%</span>
              <div className="ab-gauge-bar" aria-hidden="true">
                <div className="ab-gauge-fill" style={{ width: `${proposal.matchScore}%` }} />
              </div>
              <span className="ab-metrics-meta">
                {proposal.metrics?.daysOnCampus ?? 0} campus day(s) ·{' '}
                {proposal.metrics?.daysOff?.length
                  ? `Off: ${proposal.metrics.daysOff.join(', ')}`
                  : 'No days off'}
              </span>
            </div>

            <div className="ab-prefs-card">
              <h2>Preferences checklist</h2>
              {proposal.preferenceResults?.length ? (
                <ul className="ab-pref-list">
                  {proposal.preferenceResults.map((pref, idx) => {
                    const st = PREF_STATUS[pref.status] || PREF_STATUS.not_satisfied;
                    return (
                      <li key={idx} className="ab-pref-item">
                        <span>
                          <strong>P{pref.priority}:</strong> {pref.label} — <small>{pref.detail}</small>
                        </span>
                        <span className={`ab-pref-badge is-${pref.status}`}>
                          <span aria-hidden="true">{st.icon}</span> {st.label}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="hint" style={{ margin: 0 }}>
                  No explicit student preferences submitted; optimized for minimal gaps and fewer campus days.
                </p>
              )}
            </div>
          </div>

          {proposal.calendarPreview && (
            <section className="ab-calendar-section" aria-label="Proposed weekly schedule">
              <AutoBuilderCalendar
                schedule={{
                  courses: (proposal.assignments || []).map((a) => ({
                    courseCode: a.code,
                    courseName: a.name,
                    creditHours: a.creditHours,
                  })),
                  ...proposal.calendarPreview,
                }}
                availableOptions={proposal.availableOptions || {}}
                disabled={loading || moving || accepting || accepted}
                onMoveSlot={handleMoveSlot}
              />
            </section>
          )}
        </>
      )}
    </div>
  );
}
