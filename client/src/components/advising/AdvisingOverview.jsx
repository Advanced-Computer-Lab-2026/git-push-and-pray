import { useEffect, useState } from 'react';
import apiClient from '../../services/apiClient';
import LoadingState from '../common/LoadingState';

export default function AdvisingOverview({ studentId }) {
  const [result, setResult] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    apiClient.get(`/advisor-courses/${encodeURIComponent(studentId)}/advising-overview`, { signal: controller.signal })
      .then(({ data }) => setResult({ studentId, overview: data.data }))
      .catch((error) => {
        if (!controller.signal.aborted) setResult({
          studentId,
          error: error.response?.data?.message || 'Could not load the advising overview.',
        });
      });
    return () => controller.abort();
  }, [studentId]);

  if (result?.studentId !== studentId) {
    return <LoadingState as="p" className="advising-overview-state" label="Loading advising overview" />;
  }
  if (result.error) return <p className="advising-overview-state is-error" role="alert">{result.error}</p>;
  // Tolerate partial responses: a missing field shows a fallback instead of crashing the dialog.
  const overview = result.overview || {};
  const eligibility = overview.bachelorEligibility || {};
  return (
    <section className="advising-overview" aria-label="Advising overview">
      <h3 className="advising-overview-title">Advising overview</h3>
      <dl className="student-details-list">
        <div className="student-details-item"><dt>Advising reason</dt><dd>{overview.advisingReason || 'No reason recorded'}</dd></div>
        <div className="student-details-item">
          <dt>Credit-hour allowance</dt>
          <dd>{overview.standardAllowance ?? '—'} hours{overview.isProbation && ' (probation)'}</dd>
        </div>
        <div className="student-details-item"><dt>Schedule status</dt><dd>{overview.scheduleStatus || '—'}</dd></div>
        {overview.blockingStep && <div className="student-details-item"><dt>Blocking step</dt><dd>{overview.blockingStep}</dd></div>}
        <div className="student-details-item">
          <dt>Bachelor-project eligibility</dt>
          <dd>{eligibility.eligible ? 'Eligible' : eligibility.reason || 'Not available'}</dd>
        </div>
      </dl>
    </section>
  );
}
