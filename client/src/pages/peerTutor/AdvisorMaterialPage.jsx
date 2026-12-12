import { useEffect, useState } from 'react';
import Badge from '../../components/common/Badge';
import ExtraHoursPagination from '../../components/common/ExtraHoursPagination';
import LoadingState from '../../components/common/LoadingState';
import Modal from '../../components/common/Modal';
import TutorHeader from './TutorHeader';
import SuccessToast from '../../components/common/SuccessToast';
import { peerTutorApi } from '../../services/peerTutorService';
import CourseSearch from './CourseSearch';
import { pollUntil, usePagedList } from './peerTutorHooks';
import './PeerTutor.css';

const SOURCE_LABELS = { llm: 'Written by AI from your material', manual: 'Edited by an advisor', fixture: 'Built-in sample questions (not written by AI)', cache: 'Reused from identical material' };
const STATUS_VARIANT = { approved: 'core', draft: 'elective', generating: 'elective', failed: 'huma' };

function TestEditor({ testId, onClose, onSaved }) {
  const [test, setTest] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    peerTutorApi.test(testId).then(setTest).catch((err) => setError(err.message));
  }, [testId]);

  const update = (qi, patch) => setTest({ ...test, questions: test.questions.map((q, i) => (i === qi ? { ...q, ...patch } : q)) });
  const editable = test?.status === 'draft';

  const save = async (approve) => {
    setError('');
    try {
      await peerTutorApi.saveTest(testId, test.questions);
      if (approve) await peerTutorApi.approveTest(testId);
      onSaved(approve ? 'Test approved. Students can now take it.' : 'Draft saved.');
    } catch (err) {
      setError(err.message);
    }
  };

  const footer = editable && (
    <>
      <button type="button" className="btn-secondary" onClick={() => save(false)}>Save draft</button>
      <button type="button" className="btn-primary" onClick={() => save(true)}>Save and approve</button>
    </>
  );

  return (
    <Modal isOpen onClose={onClose} title="Review practice test" footer={footer}>
      {!test ? <LoadingState label="Loading test" compact /> : (
        <div className="pt-section">
          <p className="pt-muted">
            {SOURCE_LABELS[test.source] || test.source}. {editable ? 'Students never see drafts.' : `Status: ${test.status}.`}
          </p>
          {test.source === 'fixture' && (
            <p className="pt-error" role="alert">
              These are built-in sample questions. Use Generate test on the material to have the AI write a test from it.
            </p>
          )}
          {test.notes?.length > 0 && (
            <ul className="pt-error" aria-label="Check before approving">
              {test.notes.map((note) => <li key={note}>{note}</li>)}
            </ul>
          )}
          {test.questions.map((q, qi) => (
            <fieldset key={qi} className="pt-question" disabled={!editable}>
              <legend>Question {qi + 1}</legend>
              <input aria-label={`Question ${qi + 1} text`} className="form-control" value={q.q} onChange={(e) => update(qi, { q: e.target.value })} />
              <input aria-label={`Question ${qi + 1} topic`} className="form-control" value={q.topic} onChange={(e) => update(qi, { topic: e.target.value })} />
              {q.options.map((option, oi) => (
                <label key={oi}>
                  <input type="radio" name={`answer-${qi}`} aria-label={`Correct answer ${oi + 1}`} checked={q.answer === oi} onChange={() => update(qi, { answer: oi })} />
                  <input aria-label={`Option ${oi + 1}`} className="form-control" value={option}
                    onChange={(e) => update(qi, { options: q.options.map((o, i) => (i === oi ? e.target.value : o)) })} />
                </label>
              ))}
              {editable && (
                <button type="button" className="btn-danger btn-sm" onClick={() => setTest({ ...test, questions: test.questions.filter((_, i) => i !== qi) })}>
                  Remove question
                </button>
              )}
            </fieldset>
          ))}
          {error && <p className="pt-error" role="alert">{error}</p>}
        </div>
      )}
    </Modal>
  );
}

export default function AdvisorMaterialPage() {
  const [course, setCourse] = useState(null);
  const [form, setForm] = useState({ title: '', topics: '', text: '' });
  const [file, setFile] = useState(null);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const [busy, setBusy] = useState('');
  const [editing, setEditing] = useState(null);
  const materials = usePagedList((page) => peerTutorApi.materials({ page, courseId: course?._id }), [course?._id]);
  const tests = usePagedList((page) => peerTutorApi.tests({ page, courseId: course?._id }), [course?._id]);

  const upload = async (event) => {
    event.preventDefault();
    setError('');
    try {
      if (file) {
        const data = new FormData();
        data.append('file', file);
        data.append('courseId', course._id);
        data.append('title', form.title);
        data.append('topics', form.topics);
        await peerTutorApi.uploadMaterialPdf(data);
      } else {
        await peerTutorApi.uploadMaterial({ courseId: course._id, title: form.title, topics: form.topics, text: form.text });
      }
      setToast('Material uploaded. Generate a test from it next.');
      setForm({ title: '', topics: '', text: '' });
      setFile(null);
      materials.refresh(1);
    } catch (err) {
      setError(err.message);
    }
  };

  const generate = async (materialId) => {
    setError('');
    setBusy(materialId);
    try {
      const job = await peerTutorApi.generateTest(materialId);
      const test = job.status === 'generating'
        // The AI writes the test and then checks its answers; on the free tier this can take a few minutes.
        ? await pollUntil(() => peerTutorApi.test(job.jobId), (t) => t.status !== 'generating', { attempts: 200, interval: 3000 })
        : await peerTutorApi.test(job.jobId);
      if (test.status === 'failed') throw new Error(test.error || 'Test generation failed.');
      setToast(job.cached ? 'This material already has a test; opening it.' : 'Draft test ready for review.');
      tests.refresh(1);
      setEditing(test._id);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy('');
    }
  };

  return (
    <div className="page pt-page">
      <TutorHeader title="Material & Practice Tests" subtitle="Upload course material; AI drafts a practice test that you edit and approve before students see it." />
      <SuccessToast message={toast} onDismiss={() => setToast('')} />
      {error && <p className="pt-error" role="alert">{error}</p>}
      <div className="pt-grid">
        <form className="card pt-section" onSubmit={upload}>
          <h2>Upload material</h2>
          <CourseSearch id="pt-material-course" label="Course" search={peerTutorApi.searchAllCourses} onSelect={setCourse} selectedId={course?._id} />
          <div className="form-group">
            <label htmlFor="pt-title">Title</label>
            <input id="pt-title" className="form-control" required maxLength={160} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          </div>
          <div className="form-group">
            <label htmlFor="pt-topics">Topics (comma separated)</label>
            <input id="pt-topics" className="form-control" required value={form.topics} onChange={(e) => setForm({ ...form, topics: e.target.value })} />
          </div>
          <div className="form-group">
            <label htmlFor="pt-text">Material text</label>
            <textarea id="pt-text" className="form-control" rows={6} disabled={Boolean(file)} value={form.text} onChange={(e) => setForm({ ...form, text: e.target.value })} />
          </div>
          <div className="form-group">
            <label htmlFor="pt-pdf">…or a PDF (text is extracted)</label>
            <input id="pt-pdf" type="file" accept="application/pdf,.pdf" onChange={(e) => setFile(e.target.files?.[0] || null)} />
          </div>
          <button type="submit" className="btn-primary" disabled={!course}>Upload</button>
        </form>

        <section className="card pt-section">
          <h2>Materials{course ? ` · ${course.code}` : ''}</h2>
          {materials.loading ? <LoadingState label="Loading materials" compact /> : (
            <ul className="pt-list">
              {materials.items.map((m) => (
                <li key={m._id} className="pt-row">
                  <span>{m.course?.code} · {m.title}</span>
                  <button type="button" className="btn-secondary btn-sm" disabled={busy === m._id} onClick={() => generate(m._id)}>
                    {busy === m._id ? 'AI is writing the test…' : 'Generate test'}
                  </button>
                </li>
              ))}
              {materials.items.length === 0 && <li className="pt-muted">No material yet.</li>}
            </ul>
          )}
          <ExtraHoursPagination page={materials.page} totalPages={materials.totalPages} onPageChange={materials.setPage} />

          <h2>Practice tests</h2>
          <ul className="pt-list">
            {tests.items.map((t) => (
              <li key={t._id} className="pt-row">
                <span>{t.course?.code} · {t.material?.title}</span>
                <Badge variant={STATUS_VARIANT[t.status]}>{t.status}</Badge>
                <button type="button" className="btn-secondary btn-sm" onClick={() => setEditing(t._id)}>Review</button>
              </li>
            ))}
            {tests.items.length === 0 && <li className="pt-muted">No tests yet.</li>}
          </ul>
          <ExtraHoursPagination page={tests.page} totalPages={tests.totalPages} onPageChange={tests.setPage} />
        </section>
      </div>
      {editing && (
        <TestEditor testId={editing} onClose={() => setEditing(null)}
          onSaved={(message) => { setToast(message); setEditing(null); tests.refresh(); }} />
      )}
    </div>
  );
}
