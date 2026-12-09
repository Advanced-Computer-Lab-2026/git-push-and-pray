import { useCallback, useEffect, useState } from 'react';
import LoadingState from '../common/LoadingState';
import Modal from '../common/Modal';
import AutoBuilderCalendar from './AutoBuilderCalendar';
import {
  acceptAutoSchedule,
  moveAutoScheduleSlot,
  proposeAutoSchedule,
} from '../../services/autoBuilderService';
import './AutoBuilderModal.css';

const PREF_STATUS = {
  satisfied: { icon: '✓', label: 'Satisfied' },
  partly: { icon: '◐', label: 'Partly' },
  not_satisfied: { icon: '✕', label: 'Not satisfied' },
};

export default function AutoBuilderModal({
  isOpen,
  onClose,
  studentId,
  termId = null,
  onAccepted,
}) {
  const [includeSuggestedCourses, setIncludeSuggestedCourses] = useState(false);
  const [excludedSignatures, setExcludedSignatures] = useState([]);
  const [proposal, setProposal] = useState(null);
  const [loading, setLoading] = useState(false);
  const [moving, setMoving] = useState(false);
  const [accepting, setAccepting] = useState(false);
  const [error, setError] = useState('');

  const runPropose = useCallback(
    async ({ suggest = includeSuggestedCourses, exclude = [], randomize = false } = {}) => {
      if (!studentId) return;
      setLoading(true);
      setError('');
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
    if (!isOpen) return;
    setExcludedSignatures([]);
    runPropose({ suggest: includeSuggestedCourses, exclude: [], randomize: false });
  }, [isOpen, includeSuggestedCourses, runPropose]);

  const handleRegenerate = () => {
    const nextExcluded = proposal?.signature
      ? [...new Set([...excludedSignatures, proposal.signature])]
      : excludedSignatures;
    setExcludedSignatures(nextExcluded);
    runPropose({ suggest: includeSuggestedCourses, exclude: nextExcluded, randomize: true });
  };

  const handleAccept = async () => {
    if (!proposal?.proposalId) return;
    setAccepting(true);
    setError('');
    try {
      const result = await acceptAutoSchedule(studentId, proposal.proposalId);
      if (onAccepted) await onAccepted(result);
      onClose();
    } catch (err) {
      setError(err.message || 'Could not accept proposal.');
    } finally {
      setAccepting(false);
    }
  };

  const handleMoveSlot = async ({ offeringId, componentType, targetSlotId }) => {
    if (!proposal?.proposalId) return;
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

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Smart Schedule Auto-Builder"
      className="ab-modal"
      footer={(
        <div className="ab-footer-actions">
          <button type="button" className="btn-secondary" onClick={onClose} disabled={accepting}>
            Cancel
          </button>
          <button
            type="button"
            className="btn-secondary"
            onClick={handleRegenerate}
            disabled={loading || accepting}
          >
            {loading ? 'Generating…' : 'Regenerate'}
          </button>
          <button
            type="button"
            className="btn-primary"
            onClick={handleAccept}
            disabled={loading || moving || accepting || !proposal?.proposalId || (proposal?.assignments || []).every((a) => a.slots.length === 0)}
          >
            {accepting ? 'Saving draft…' : 'Accept & save draft'}
          </button>
        </div>
      )}
    >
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
          <span className="ab-metrics-meta">
            {proposal.totalCreditHours} / {proposal.maxAllowedHours} credit hours
          </span>
        )}
      </div>

      {loading && <LoadingState label="Searching clash-free slot combinations" />}

      {error && (
        <div className="alert error" role="alert" style={{ marginBottom: '0.75rem' }}>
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
              <h3>Preferences checklist</h3>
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
              disabled={loading || moving || accepting}
              onMoveSlot={handleMoveSlot}
            />
          )}
        </>
      )}
    </Modal>
  );
}
