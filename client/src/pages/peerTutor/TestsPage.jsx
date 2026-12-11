import { useEffect, useState } from 'react';
import ExtraHoursPagination from '../../components/common/ExtraHoursPagination';
import LoadingState from '../../components/common/LoadingState';
import PageHero from '../../components/common/PageHero';
import { useAuth } from '../../context/AuthContext';
import { peerTutorApi } from '../../services/peerTutorService';
import { formatDateTime, pollUntil, usePagedList } from './peerTutorHooks';
import './PeerTutor.css';

export function ReportView({ data }) {
  const { attempt, report, improvement } = data;
  return (
    <div className="pt-section">
      <p><strong>{attempt.kind === 'pre' ? 'Pre-test' : 'Post-test'} score: {attempt.score}%</strong></p>
      <div className="pt-row">
        {Object.entries(attempt.topicScores || {}).map(([topic, score]) => (
          <span key={topic} className={`pt-chip ${score < 60 ? 'is-weak' : 'is-good'}`}>{topic}: {score}%</span>
        ))}
      </div>
      {report?.status === 'ready' ? (
        <>
          <p><strong>Weak topics:</strong> {report.weakTopics.length ? report.weakTopics.join(', ') : 'none'}</p>
          <p>{report.summary}</p>
        </>
      ) : <LoadingState label="AI is analysing your answers (this can take up to a minute)" compact />}
      {improvement && (
        <div className="pt-table-wrap">
          <table className="pt-table">
            <caption className="pt-muted">Improvement: {improvement.change > 0 ? '+' : ''}{improvement.change} points overall</caption>
            <thead><tr><th>Topic</th><th>Pre</th><th>Post</th><th>Change</th></tr></thead>
            <tbody>
              {improvement.topics.map((t) => (
                <tr key={t.topic}><td>{t.topic}</td><td>{t.pre}%</td><td>{t.post}%</td><td>{t.change > 0 ? '+' : ''}{t.change}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function TakeTest({ testId, pairings, onDone }) {
  const [test, setTest] = useState(null);
  const [answers, setAnswers] = useState([]);
  const [kind, setKind] = useState('pre');
  const [pairingId, setPairingId] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    peerTutorApi.test(testId).then((data) => {
      setTest(data);
      setAnswers(data.questions.map(() => -1));
    }).catch((err) => setError(err.message));
  }, [testId]);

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

  return (
    <form className="card pt-section" onSubmit={submit}>
      <h2>{test.course.code} practice test</h2>
      <div className="pt-row">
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
      {test.questions.map((q, qi) => (
        <fieldset key={qi} className="pt-question">
          <legend>{qi + 1}. {q.q} <span className="pt-chip">{q.topic}</span></legend>
          {q.options.map((option, oi) => (
            <label key={oi}>
              <input type="radio" name={`q${qi}`} checked={answers[qi] === oi}
                onChange={() => setAnswers(answers.map((a, i) => (i === qi ? oi : a)))} />
              {option}
            </label>
          ))}
        </fieldset>
      ))}
      {error && <p className="pt-error" role="alert">{error}</p>}
      <button type="submit" className="btn-primary" disabled={busy}>{busy ? 'Submitting…' : 'Submit answers'}</button>
    </form>
  );
}

export default function TestsPage() {
  const { user } = useAuth();
  const myId = String(user?._id || user?.id || '');
  const [testId, setTestId] = useState(null);
  const [report, setReport] = useState(null);
  const [pairings, setPairings] = useState([]);
  const [error, setError] = useState('');
  const tests = usePagedList((page) => peerTutorApi.tests({ page }));
  const attempts = usePagedList((page) => peerTutorApi.myAttempts(page));

  useEffect(() => {
    peerTutorApi.pairings({ status: 'approved', limit: 50 })
      .then((data) => setPairings(data.items.filter((p) => String(p.tutee._id) === myId)))
      .catch(() => setPairings([]));
  }, [myId]);

  const openReport = async (attemptId) => {
    setTestId(null);
    setError('');
    try {
      setReport(await peerTutorApi.report(attemptId));
      setReport(await pollUntil(() => peerTutorApi.report(attemptId), (r) => r.report?.status === 'ready'));
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="page">
      <PageHero title="Practice Tests" subtitle="Take a pre-test to find your weak topics, then a post-test on the same topics after tutoring." />
      {error && <p className="pt-error" role="alert">{error}</p>}
      <div className="pt-grid">
        <section className="card pt-section">
          <h2>Available tests</h2>
          {tests.loading ? <LoadingState label="Loading tests" compact /> : (
            <ul className="pt-list">
              {tests.items.map((t) => (
                <li key={t._id} className="pt-row">
                  <span>{t.course.code} · {t.material?.title}</span>
                  <button type="button" className="btn-secondary btn-sm" onClick={() => { setReport(null); setTestId(t._id); }}>Take test</button>
                </li>
              ))}
              {tests.items.length === 0 && <li className="pt-muted">No approved tests yet.</li>}
            </ul>
          )}
          <ExtraHoursPagination page={tests.page} totalPages={tests.totalPages} onPageChange={tests.setPage} />

          <h2>My attempts</h2>
          <ul className="pt-list">
            {attempts.items.map((a) => (
              <li key={a._id} className="pt-row">
                <span>{a.test?.course?.code} · {a.kind}-test · {a.score}% · {formatDateTime(a.createdAt)}</span>
                <button type="button" className="btn-secondary btn-sm" onClick={() => openReport(a._id)}>View report</button>
              </li>
            ))}
            {attempts.items.length === 0 && <li className="pt-muted">No attempts yet.</li>}
          </ul>
          <ExtraHoursPagination page={attempts.page} totalPages={attempts.totalPages} onPageChange={attempts.setPage} />
        </section>

        {testId && (
          <TakeTest testId={testId} pairings={pairings} onDone={(attemptId) => { attempts.refresh(1); openReport(attemptId); }} />
        )}
        {report && <section className="card pt-section"><h2>Analysis report</h2><ReportView data={report} /></section>}
      </div>
    </div>
  );
}
