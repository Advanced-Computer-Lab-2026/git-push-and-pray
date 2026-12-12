import { useEffect, useRef, useState } from 'react';
import ExtraHoursPagination from '../../components/common/ExtraHoursPagination';
import LoadingState from '../../components/common/LoadingState';
import TutorHeader from './TutorHeader';
import { useAuth } from '../../context/AuthContext';
import { peerTutorApi } from '../../services/peerTutorService';
import { formatDateTime, pollUntil, usePagedList } from './peerTutorHooks';
import './PeerTutor.css';

const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];
const band = (score) => (score >= 80 ? 'is-good' : score >= 60 ? 'is-mid' : 'is-weak');

function ScoreRing({ score, size = 'lg' }) {
  return (
    <span className={`pt-ring pt-ring-${size} ${band(score)}`} style={{ '--score': score }} aria-hidden="true">
      <svg viewBox="0 0 36 36"><circle cx="18" cy="18" r="15.9" pathLength="100" /><circle className="pt-ring-value" cx="18" cy="18" r="15.9" pathLength="100" /></svg>
      {size === 'lg' && <b>{score}<small>%</small></b>}
    </span>
  );
}

export function ReportView({ data }) {
  const { attempt, report, improvement } = data;
  const sorted = Object.entries(attempt.topicScores || {}).sort((a, b) => a[1] - b[1]);
  return (
    <div className="pt-section pt-report">
      <div className="pt-report-score">
        <ScoreRing score={attempt.score} />
        <div>
          <small>{attempt.kind === 'pre' ? 'Pre-test' : 'Post-test'}</small>
          <strong>{attempt.kind === 'pre' ? 'Pre-test' : 'Post-test'} score: {attempt.score}%</strong>
          {improvement && (
            <span className={`pt-delta ${improvement.change >= 0 ? 'is-up' : 'is-down'}`}>
              {improvement.change > 0 ? '+' : ''}{improvement.change} points since the pre-test
            </span>
          )}
        </div>
      </div>

      <div className="pt-topic-scores">
        {sorted.map(([topic, score], i) => (
          <div key={topic} className={band(score)} style={{ '--i': i }}>
            <span>{topic}</span><strong>{score}%</strong>
            <span className="pt-bar" role="progressbar" aria-label={topic} aria-valuenow={score} aria-valuemin="0" aria-valuemax="100">
              <i style={{ '--w': `${score}%` }} />
            </span>
          </div>
        ))}
      </div>

      {report?.status === 'ready' ? (
        <div className="pt-insight">
          <div className="pt-insight-head">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 3l1.9 4.6L18.5 9.5l-4.6 1.9L12 16l-1.9-4.6L5.5 9.5l4.6-1.9z" /><path d="M19 15l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z" />
            </svg>
            <strong>{report.source === 'llm' ? 'AI feedback' : 'Feedback'}</strong>
          </div>
          <div className="pt-chips">
            <span className="pt-muted">Weak topics:</span>
            {report.weakTopics.length
              ? report.weakTopics.map((t) => <span key={t} className="pt-chip is-weak">{t}</span>)
              : <span className="pt-chip is-good">none</span>}
          </div>
          <p>{report.summary}</p>
        </div>
      ) : (
        <div className="pt-ai-writing pt-ai-wide" role="status">
          <span className="pt-ai-dots" aria-hidden="true"><i /><i /><i /></span>
          AI is analysing your answers (this can take up to a minute)
        </div>
      )}

      {improvement && (
        <div className="pt-table-wrap">
          <table className="pt-table">
            <caption className="pt-muted">Improvement: {improvement.change > 0 ? '+' : ''}{improvement.change} points overall</caption>
            <thead><tr><th>Topic</th><th>Pre</th><th>Post</th><th>Change</th></tr></thead>
            <tbody>
              {improvement.topics.map((t) => (
                <tr key={t.topic}>
                  <td>{t.topic}</td><td>{t.pre ?? '—'}%</td><td>{t.post ?? '—'}%</td>
                  <td><span className={`pt-delta ${t.change > 0 ? 'is-up' : t.change < 0 ? 'is-down' : ''}`}>{t.change > 0 ? '+' : ''}{t.change ?? '—'}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function TakeTest({ testId, pairings, onDone, onCancel }) {
  const [test, setTest] = useState(null);
  const [answers, setAnswers] = useState([]);
  const [kind, setKind] = useState('pre');
  const [pairingId, setPairingId] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const formRef = useRef(null);

  useEffect(() => {
    peerTutorApi.test(testId).then((data) => {
      setTest(data);
      setAnswers(data.questions.map(() => -1));
    }).catch((err) => setError(err.message));
  }, [testId]);

  useEffect(() => { if (test) formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, [test]);

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const result = await peerTutorApi.submitAttempt(testId, { kind, answers, pairingId: pairingId || undefined });
      onDone(result.attemptId);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (!test) return error ? <p className="pt-error">{error}</p> : <LoadingState label="Loading test" compact />;
  const coursePairings = pairings.filter((p) => String(p.course._id) === String(test.course._id));
  const answered = answers.filter((a) => a >= 0).length;
  const total = test.questions.length;

  return (
    <form ref={formRef} className="card pt-section pt-take" onSubmit={submit}>
      <div className="pt-section-head">
        <h2>{test.course.code} practice test</h2>
        <button type="button" className="btn-secondary btn-sm" onClick={onCancel}>Close test</button>
      </div>
      <div className="pt-take-setup">
        <div className="form-group">
          <label htmlFor="pt-kind">Attempt</label>
          <select id="pt-kind" className="form-control" value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="pre">Pre-test (before tutoring)</option>
            <option value="post">Post-test (after tutoring)</option>
          </select>
        </div>
        <div className="form-group">
          <label htmlFor="pt-pairing">Tutoring pairing</label>
          <select id="pt-pairing" className="form-control" value={pairingId} onChange={(e) => setPairingId(e.target.value)}>
            <option value="">None</option>
            {coursePairings.map((p) => <option key={p._id} value={p._id}>with {p.tutor.fullName}</option>)}
          </select>
        </div>
      </div>

      <div className="pt-progress" aria-live="polite">
        <span className="pt-bar"><i style={{ '--w': `${(answered / total) * 100}%` }} /></span>
        <span>{answered} of {total} answered</span>
      </div>

      {test.questions.map((q, qi) => (
        <fieldset key={qi} className={`pt-question${answers[qi] >= 0 ? ' is-answered' : ''}`}>
          <legend><span className="pt-qnum">{qi + 1}</span><span className="pt-qtext">{q.q}</span> <span className="pt-chip">{q.topic}</span></legend>
          {q.options.map((option, oi) => (
            <label key={oi}>
              <input type="radio" name={`q${qi}`} checked={answers[qi] === oi}
                onChange={() => setAnswers(answers.map((a, i) => (i === qi ? oi : a)))} />
              <span className="pt-letter" aria-hidden="true">{LETTERS[oi]}</span>
              <span>{option}</span>
            </label>
          ))}
        </fieldset>
      ))}
      {error && <p className="pt-error" role="alert">{error}</p>}
      <button type="submit" className="btn-primary pt-submit" disabled={busy || answered < total}>
        {busy ? 'Submitting…' : answered < total ? `Answer ${total - answered} more to submit` : 'Submit answers'}
      </button>
    </form>
  );
}

export default function TestsPage() {
  const { user } = useAuth();
  const myId = String(user?._id || user?.id || '');
  const [testId, setTestId] = useState(null);
  const [report, setReport] = useState(null);
  const [loadingReport, setLoadingReport] = useState(false);
  const [pairings, setPairings] = useState([]);
  const [error, setError] = useState('');
  const tests = usePagedList((page) => peerTutorApi.tests({ page }));
  const attempts = usePagedList((page) => peerTutorApi.myAttempts(page));
  const reportRef = useRef(null);

  useEffect(() => {
    peerTutorApi.pairings({ status: 'approved', limit: 50 })
      .then((data) => setPairings(data.items.filter((p) => String(p.tutee._id) === myId)))
      .catch(() => setPairings([]));
  }, [myId]);

  const reportAttemptId = report?.attempt?._id;
  useEffect(() => { if (reportAttemptId) reportRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, [reportAttemptId]);

  const selection = useRef(0);
  const openReport = async (attemptId) => {
    const current = ++selection.current;
    setLoadingReport(true);
    setTestId(null);
    setReport(null);
    setError('');
    try {
      const initial = await peerTutorApi.report(attemptId);
      if (selection.current !== current) return;
      setReport(initial);
      setLoadingReport(false);
      if (initial.report?.status !== 'ready') {
        const updated = await pollUntil(() => peerTutorApi.report(attemptId), (r) => selection.current !== current || r.report?.status === 'ready');
        if (selection.current === current) setReport(updated);
      }
    } catch (err) {
      if (selection.current === current) { setError(err.message); setLoadingReport(false); }
    }
  };

  const startTest = (id) => { selection.current++; setLoadingReport(false); setReport(null); setTestId(id); };

  return (
    <div className="page pt-page">
      <TutorHeader art="tests" title="Practice Tests" subtitle="Take a pre-test to find your weak topics, then a post-test on the same topics after tutoring." />
      {error && <p className="pt-callout is-error" role="alert">{error}</p>}
      <div className="pt-test-library">
        <section className="card pt-section">
          <div className="pt-section-head"><h2>Available tests</h2><span className="pt-count">{tests.items.length}</span></div>
          {tests.error && <p role="alert" className="pt-error">{tests.error}</p>}
          {tests.loading ? <LoadingState label="Loading tests" compact /> : (
            <ul className="pt-list">
              {tests.items.map((t) => (
                <li key={t._id} className={`pt-material${testId === t._id ? ' is-active' : ''}`}>
                  <div className="pt-material-main"><small>{t.course.code}</small><strong>{t.material?.title}</strong></div>
                  <button type="button" className="btn-primary btn-sm" onClick={() => startTest(t._id)}>Take test</button>
                </li>
              ))}
              {!tests.error && tests.items.length === 0 && <li className="pt-empty">No approved tests yet.</li>}
            </ul>
          )}
          {tests.totalPages > 1 && <ExtraHoursPagination page={tests.page} totalPages={tests.totalPages} onPageChange={tests.setPage} />}
        </section>

        <section className="card pt-section">
          <div className="pt-section-head"><h2>My attempts</h2><span className="pt-count">{attempts.items.length}</span></div>
          {attempts.error && <p role="alert" className="pt-error">{attempts.error}</p>}
          {attempts.loading && <LoadingState label="Loading attempts" compact />}
          <ul className="pt-list">
            {attempts.items.map((a) => (
              <li key={a._id} className={`pt-material${report?.attempt?._id === a._id ? ' is-active' : ''}`}>
                <ScoreRing score={a.score} size="sm" />
                <div className="pt-material-main">
                  <small>{a.test?.course?.code} · {a.kind === 'pre' ? 'Pre-test' : 'Post-test'}</small>
                  <strong>{a.kind === 'pre' ? 'Pre-test' : 'Post-test'} · {a.score}%</strong>
                  <time>{formatDateTime(a.createdAt)}</time>
                </div>
                <button type="button" className="btn-secondary btn-sm" onClick={() => openReport(a._id)}>View report</button>
              </li>
            ))}
            {!attempts.loading && !attempts.error && attempts.items.length === 0 && <li className="pt-empty">No attempts yet. Take a pre-test to see your weak topics.</li>}
          </ul>
          {attempts.totalPages > 1 && <ExtraHoursPagination page={attempts.page} totalPages={attempts.totalPages} onPageChange={attempts.setPage} />}
        </section>

        {testId && (
          <TakeTest testId={testId} pairings={pairings} onCancel={() => setTestId(null)}
            onDone={(attemptId) => { attempts.refresh(1); openReport(attemptId); }} />
        )}
        {loadingReport && <LoadingState label="Loading analysis report" compact />}
        {report && (
          <section ref={reportRef} className="card pt-section">
            <div className="pt-section-head">
              <h2>Analysis report</h2>
              <button type="button" className="btn-secondary btn-sm" onClick={() => { selection.current++; setReport(null); }}>Close report</button>
            </div>
            <ReportView data={report} />
          </section>
        )}
      </div>
    </div>
  );
}
