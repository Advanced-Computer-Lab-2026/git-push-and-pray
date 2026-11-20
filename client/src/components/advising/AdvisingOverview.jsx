import { useEffect, useState } from 'react';
import apiClient from '../../services/apiClient';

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

  if (result?.studentId !== studentId) return <p role="status">Loading advising overview…</p>;
  if (result.error) return <p role="alert">{result.error}</p>;
  const { overview } = result;
  return (
    <dl className="student-details-list">
      <div><dt>Advising reason</dt><dd>{overview.advisingReason || 'No reason recorded'}</dd></div>
      <div>
        <dt>Credit-hour allowance</dt>
        <dd>{overview.standardAllowance} hours{overview.isProbation && ' (probation)'}</dd>
      </div>
      <div><dt>Schedule status</dt><dd>{overview.scheduleStatus}</dd></div>
      {overview.blockingStep && <div><dt>Blocking step</dt><dd>{overview.blockingStep}</dd></div>}
      <div>
        <dt>Bachelor-project eligibility</dt>
        <dd>{overview.bachelorEligibility.eligible ? 'Eligible' : overview.bachelorEligibility.reason}</dd>
      </div>
    </dl>
  );
}
