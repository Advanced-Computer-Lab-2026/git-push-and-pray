import { useMemo, useState } from 'react';
import { offeringService } from '../../services/offeringService';
import LoadingState from '../common/LoadingState';

const SOURCE_SEASONS = ['winter', 'spring', 'summer'];

function termLabel(term) {
  return `${term.season} ${term.academicYear}`;
}

function termStartTime(term) {
  const startTime = new Date(term.dates?.termStart).getTime();
  return Number.isFinite(startTime) ? startTime : null;
}

function isEligibleSourceTerm(sourceTerm, targetTerm) {
  if (!sourceTerm || !targetTerm) return false;
  const sourceStart = termStartTime(sourceTerm);
  const targetStart = termStartTime(targetTerm);
  return (
    SOURCE_SEASONS.includes(String(sourceTerm.season || '').toLowerCase()) &&
    sourceStart !== null &&
    targetStart !== null &&
    sourceStart < targetStart
  );
}

function getErrorMessage(error) {
  return error.response?.data?.message || error.message || 'Failed to duplicate course offerings.';
}

export default function DuplicateOfferingsForm({
  terms,
  initialTargetTermId,
  onCompleted,
  onCancel,
}) {
  const [sourceTermId, setSourceTermId] = useState('');
  const [targetTermId, setTargetTermId] = useState(initialTargetTermId || '');
  const [step, setStep] = useState('selection');
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [preview, setPreview] = useState(null);
  const [result, setResult] = useState(null);

  const sourceTerms = useMemo(() => {
    const targetTerm = terms.find((term) => term._id === targetTermId);
    return terms
      .filter((term) => isEligibleSourceTerm(term, targetTerm))
      .sort((first, second) => termStartTime(second) - termStartTime(first));
  }, [terms, targetTermId]);

  function handleTargetChange(event) {
    const nextTargetTermId = event.target.value;
    const nextTargetTerm = terms.find((term) => term._id === nextTargetTermId);
    const currentSourceTerm = terms.find((term) => term._id === sourceTermId);
    setTargetTermId(nextTargetTermId);
    if (!isEligibleSourceTerm(currentSourceTerm, nextTargetTerm)) {
      setSourceTermId('');
    }
    setError('');
    setPreview(null);
    setResult(null);
  }

  async function handleReview(event) {
    event.preventDefault();
    setError('');
    setPreview(null);
    setResult(null);

    const sourceTerm = terms.find((term) => term._id === sourceTermId);
    const targetTerm = terms.find((term) => term._id === targetTermId);
    if (!isEligibleSourceTerm(sourceTerm, targetTerm)) {
      setError('Select an earlier Winter, Spring, or Summer source term.');
      return;
    }
    if (!targetTermId) {
      setError('Select a target academic term.');
      return;
    }

    try {
      setLoadingPreview(true);
      const [sourceOfferings, targetOfferings] = await Promise.all([
        offeringService.getOfferings({ term: sourceTermId }),
        offeringService.getOfferings({ term: targetTermId }),
      ]);
      const targetCourseIds = new Set(
        (targetOfferings || []).map((offering) =>
          String(offering.course?._id || offering.course),
        ),
      );
      const toCopy = [];
      const toSkip = [];

      for (const offering of sourceOfferings || []) {
        const courseId = String(offering.course?._id || offering.course);
        const previewOffering = {
          sourceOfferingId: String(offering._id),
          courseCode: offering.course?.code || 'Course',
          courseName: offering.course?.name || '',
        };
        if (targetCourseIds.has(courseId)) {
          toSkip.push(previewOffering);
        } else {
          toCopy.push(previewOffering);
        }
      }

      setPreview({ sourceTerm, targetTerm, toCopy, toSkip });
      setStep('review');
    } catch (previewError) {
      setError(getErrorMessage(previewError));
    } finally {
      setLoadingPreview(false);
    }
  }

  async function handleConfirm() {
    if (!preview || preview.toCopy.length === 0) return;

    setSaving(true);
    setError('');
    try {
      const copyResult = await offeringService.duplicateOfferings({
        sourceTermId,
        targetTermId,
      });
      setResult(copyResult);
      setStep('result');
      await onCompleted(targetTermId);
    } catch (copyError) {
      setError(getErrorMessage(copyError));
    } finally {
      setSaving(false);
    }
  }

  const submitDisabled =
    loadingPreview || !sourceTerms.some((term) => term._id === sourceTermId) || !targetTermId;

  return (
    <div className="offering-duplicate-form">
      {error && (
        <div className="offering-alert" role="alert">
          {error}
        </div>
      )}

      {step === 'selection' && (
        <form onSubmit={handleReview}>
          <p className="offering-duplicate-intro">
            Choose the source and target terms. You can review which offerings will be copied or
            skipped before confirming.
          </p>

          <div className="offering-form-grid">
            <div className="offering-form-field">
              <label htmlFor="duplicate-source-term">Source academic term</label>
              <select
                id="duplicate-source-term"
                className="form-control"
                value={sourceTermId}
                onChange={(event) => {
                  setSourceTermId(event.target.value);
                  setError('');
                  setPreview(null);
                }}
                disabled={loadingPreview || sourceTerms.length === 0}
                required
              >
                <option value="">Select a previous Winter, Spring, or Summer term</option>
                {sourceTerms.map((term) => (
                  <option key={term._id} value={term._id}>
                    {termLabel(term)}
                  </option>
                ))}
              </select>
              {sourceTerms.length === 0 && (
                <span className="offering-form-hint">
                  No earlier Winter, Spring, or Summer terms are available for this target.
                </span>
              )}
            </div>

            <div className="offering-form-field">
              <label htmlFor="duplicate-target-term">Target academic term</label>
              <select
                id="duplicate-target-term"
                className="form-control"
                value={targetTermId}
                onChange={handleTargetChange}
                disabled={loadingPreview}
                required
              >
                <option value="">Select a target term</option>
                {terms.map((term) => (
                  <option key={term._id} value={term._id}>
                    {termLabel(term)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="offering-form-actions">
            <button type="button" className="btn-secondary" onClick={onCancel} disabled={loadingPreview}>
              Cancel
            </button>
            <button type="submit" className="btn-primary" disabled={submitDisabled}>
              {loadingPreview ? <LoadingState as="span" compact label="Loading review" /> : 'Review duplication'}
            </button>
          </div>
        </form>
      )}

      {step === 'review' && preview && (
        <section className="offering-duplicate-result">
          <h3>Review duplication</h3>
          <p>
            Source: <strong>{termLabel(preview.sourceTerm)}</strong> → target:{' '}
            <strong>{termLabel(preview.targetTerm)}</strong>
          </p>
          <p role="status">
            {preview.toCopy.length} offering(s) will be copied as unpublished drafts;{' '}
            {preview.toSkip.length} existing target offering(s) will be skipped.
          </p>

          {preview.toCopy.length > 0 ? (
            <div className="offering-duplicate-result-group">
              <h4>Will be copied</h4>
              <ul>
                {preview.toCopy.map((offering) => (
                  <li key={offering.sourceOfferingId}>
                    {offering.courseCode}
                    {offering.courseName ? ` — ${offering.courseName}` : ''}
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="offering-form-hint">There are no new offerings to copy.</p>
          )}

          {preview.toSkip.length > 0 && (
            <div className="offering-duplicate-result-group">
              <h4>Will be skipped</h4>
              <ul>
                {preview.toSkip.map((offering) => (
                  <li key={offering.sourceOfferingId}>
                    {offering.courseCode}
                    {offering.courseName ? ` — ${offering.courseName}` : ''} — already offered in
                    the target term
                  </li>
                ))}
              </ul>
            </div>
          )}

          <p className="offering-form-hint">
            Room and instructor conflicts will be reported after confirmation. They do not prevent
            draft creation.
          </p>
          <div className="offering-form-actions">
            <button
              type="button"
              className="btn-secondary"
              onClick={() => {
                setStep('selection');
                setError('');
              }}
              disabled={saving}
            >
              Back
            </button>
            <button type="button" className="btn-secondary" onClick={onCancel} disabled={saving}>
              Cancel
            </button>
            <button
              type="button"
              className="btn-primary"
              onClick={handleConfirm}
              disabled={saving || preview.toCopy.length === 0}
            >
              {saving ? 'Duplicating…' : 'Confirm duplication'}
            </button>
          </div>
        </section>
      )}

      {step === 'result' && result && (
        <section className="offering-duplicate-result" aria-live="polite">
          <h3>Copy complete</h3>
          <p role="status">
            Created {result.summary.created} draft{' '}
            {result.summary.created === 1 ? 'offering' : 'offerings'}, skipped{' '}
            {result.summary.skipped}{' '}
            {result.summary.skipped === 1 ? 'existing offering' : 'existing offerings'}, and found
            conflicts in {result.summary.conflicted}{' '}
            {result.summary.conflicted === 1 ? 'offering' : 'offerings'}.
          </p>
          <p className="offering-form-hint">
            Review the drafts in the target term and publish them when they are ready.
          </p>

          {result.createdOfferings.length > 0 && (
            <div className="offering-duplicate-result-group">
              <h4>Created offerings</h4>
              <ul>
                {result.createdOfferings.map((offering) => (
                  <li key={offering.offeringId}>{offering.courseCode || 'Course'}</li>
                ))}
              </ul>
            </div>
          )}

          {result.skippedOfferings.length > 0 && (
            <div className="offering-duplicate-result-group">
              <h4>Skipped existing offerings</h4>
              <ul>
                {result.skippedOfferings.map((offering) => (
                  <li key={offering.sourceOfferingId}>
                    {offering.courseCode || 'Course'} — already offered in the target term
                  </li>
                ))}
              </ul>
            </div>
          )}

          {result.conflicts.length > 0 ? (
            <div className="offering-duplicate-result-group">
              <h4>Conflicts to review</h4>
              <ul className="offering-conflict-list">
                {result.conflicts.map((conflict) => (
                  <li
                    key={[
                      conflict.copiedOfferingId,
                      conflict.copiedSlotId,
                      conflict.conflictingOfferingId,
                      conflict.conflictingSlotId,
                      conflict.type,
                    ].join('-')}
                  >
                    <strong>{conflict.type === 'room' ? 'Room conflict' : 'Instructor conflict'}</strong>
                    {': '}
                    {conflict.copiedCourseCode || 'Copied course'} and{' '}
                    {conflict.conflictingCourseCode || 'another offering'} — {conflict.message}
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="offering-form-hint">No room or instructor conflicts were detected.</p>
          )}

          <div className="offering-form-actions">
            <button type="button" className="btn-primary" onClick={onCancel}>
              Close
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
