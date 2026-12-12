import { useEffect, useRef, useState } from 'react';
import ExtraHoursPagination from '../../components/common/ExtraHoursPagination';
import LoadingState from '../../components/common/LoadingState';
import Modal from '../../components/common/Modal';
import TutorHeader from './TutorHeader';
import SuccessToast from '../../components/common/SuccessToast';
import { peerTutorApi } from '../../services/peerTutorService';
import CourseSearch from './CourseSearch';
import { formatDateTime, pollUntil, usePagedList } from './peerTutorHooks';
import './PeerTutor.css';

const SOURCE_LABELS = { llm: 'Written by AI from your material', manual: 'Edited by an advisor', fixture: 'Built-in sample questions (not written by AI)', cache: 'Reused from identical material' };
const SHORT_SOURCE = { llm: 'AI-written', manual: 'Edited by advisor', fixture: 'Sample questions', cache: 'Reused' };
const STATUS_LABELS = { approved: 'Approved', draft: 'Draft · needs review', generating: 'AI is writing…', failed: 'Failed' };
const TEXT_TYPES = /\.(txt|md|markdown|csv)$/i;
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

function TestEditor({ testId, onClose, onSaved }) {
  const [test, setTest] = useState(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    peerTutorApi.test(testId).then(setTest).catch((err) => setError(err.message));
  }, [testId]);

  const update = (qi, patch) => setTest({ ...test, questions: test.questions.map((q, i) => (i === qi ? { ...q, ...patch } : q)) });
  const editable = test?.status === 'draft';

  const save = async (approve) => {
    setError('');
    setSaving(true);
    try {
      await peerTutorApi.saveTest(testId, test.questions);
      if (approve) await peerTutorApi.approveTest(testId);
      onSaved(approve ? 'Test approved. Students can now take it.' : 'Draft saved.');
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const footer = editable && (
    <>
      <button type="button" className="btn-secondary" disabled={saving} onClick={() => save(false)}>Save draft</button>
      <button type="button" className="btn-primary" disabled={saving} onClick={() => save(true)}>Save and approve</button>
    </>
  );

  return (
    <Modal isOpen onClose={onClose} title="Review practice test" footer={footer}>
      {!test ? (error ? <p className="pt-error" role="alert">{error}</p> : <LoadingState label="Loading test" compact />) : (
        <div className="pt-section">
          <div className="pt-editor-meta">
            <span className={`pt-status is-${test.status}`}>{STATUS_LABELS[test.status] || test.status}</span>
            <span className="pt-muted">{SOURCE_LABELS[test.source] || test.source} · {test.questions.length} questions</span>
          </div>
          {editable && <p className="pt-muted">Students never see drafts. Pick the correct answer with the circle beside each option.</p>}
          {test.source === 'fixture' && (
            <p className="pt-callout is-warn" role="alert">
              These are built-in sample questions. Use Generate test on the material to have the AI write a test from it.
            </p>
          )}
          {test.notes?.length > 0 && (
            <ul className="pt-callout is-warn" aria-label="Check before approving">
              {test.notes.map((note) => <li key={note}>{note}</li>)}
            </ul>
          )}
          {test.questions.map((q, qi) => (
            <fieldset key={qi} className="pt-question pt-question-edit" disabled={!editable}>
              <legend><span className="pt-qnum">{qi + 1}</span>Question {qi + 1}</legend>
              <textarea aria-label={`Question ${qi + 1} text`} className="form-control" rows={2} value={q.q} onChange={(e) => update(qi, { q: e.target.value })} />
              <input aria-label={`Question ${qi + 1} topic`} className="form-control pt-topic-input" value={q.topic} onChange={(e) => update(qi, { topic: e.target.value })} />
              {q.options.map((option, oi) => (
                <label key={oi} className={q.answer === oi ? 'is-correct' : ''}>
                  <input type="radio" name={`answer-${qi}`} aria-label={`Correct answer ${oi + 1}`} checked={q.answer === oi} onChange={() => update(qi, { answer: oi })} />
                  <span className="pt-letter" aria-hidden="true">{LETTERS[oi]}</span>
                  <input aria-label={`Option ${oi + 1}`} className="form-control" value={option}
                    onChange={(e) => update(qi, { options: q.options.map((o, i) => (i === oi ? e.target.value : o)) })} />
                </label>
              ))}
              {editable && (
                <button type="button" className="btn-danger btn-sm pt-remove" onClick={() => setTest({ ...test, questions: test.questions.filter((_, i) => i !== qi) })}>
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

/** Topics as removable chips; Enter or comma adds one. The parent keeps them as an array. */
function TopicInput({ topics, onChange }) {
  const [draft, setDraft] = useState('');
  const add = (value) => {
    const parts = value.split(',').map((t) => t.trim()).filter(Boolean);
    const next = [...topics];
    parts.forEach((part) => { if (!next.some((t) => t.toLowerCase() === part.toLowerCase())) next.push(part); });
    onChange(next);
    setDraft('');
  };
  return (
    <div className="pt-topics">
      {topics.map((topic) => (
        <span key={topic} className="pt-topic-chip">
          {topic}
          <button type="button" aria-label={`Remove topic ${topic}`} onClick={() => onChange(topics.filter((t) => t !== topic))}>×</button>
        </span>
      ))}
      <input id="pt-topics" className="pt-topics-field" value={draft} placeholder={topics.length ? 'Add another topic' : 'e.g. Stacks, Queues, Binary trees'}
        onChange={(e) => (e.target.value.includes(',') ? add(e.target.value) : setDraft(e.target.value))}
        onKeyDown={(e) => {
          if (e.key === 'Enter') { e.preventDefault(); if (draft.trim()) add(draft); }
          if (e.key === 'Backspace' && !draft && topics.length) onChange(topics.slice(0, -1));
        }}
        onBlur={() => draft.trim() && add(draft)} />
    </div>
  );
}

function FileDrop({ file, onFile, onText, onError }) {
  const [over, setOver] = useState(false);
  const input = useRef(null);

  const accept = async (picked) => {
    if (!picked) return;
    onError('');
    if (picked.size > MAX_FILE_BYTES) { onError('That file is over the 5 MB limit.'); return; }
    if (TEXT_TYPES.test(picked.name)) {
      // Plain-text notes are read here and land in the text box, where they can be edited before upload.
      onText((await picked.text()).slice(0, 60000), picked);
      return;
    }
    if (!/\.pdf$/i.test(picked.name)) { onError('Upload a PDF, TXT or Markdown file.'); return; }
    onFile(picked);
  };

  return (
    <div
      className={`pt-drop${over ? ' is-over' : ''}${file ? ' has-file' : ''}`}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); accept(e.dataTransfer.files?.[0]); }}
    >
      <svg className="pt-drop-art" viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M18 8h20l12 12v34a2 2 0 0 1-2 2H18a2 2 0 0 1-2-2V10a2 2 0 0 1 2-2z" />
        <path d="M38 8v12h12" />
        <path className="pt-drop-arrow" d="M32 46V28m-7 7 7-7 7 7" />
      </svg>
      {file ? (
        <div className="pt-drop-file">
          <strong>{file.name}</strong>
          <span className="pt-muted">{(file.size / 1024).toFixed(0)} KB · text is extracted on upload</span>
          <button type="button" className="btn-secondary btn-sm" onClick={() => onFile(null)}>Remove file</button>
        </div>
      ) : (
        <>
          <p><strong>Drop a file here</strong> or <button type="button" className="pt-link" onClick={() => input.current?.click()}>browse</button></p>
          <p className="pt-muted">PDF, TXT or Markdown · up to 5 MB</p>
        </>
      )}
      <input ref={input} id="pt-file" type="file" hidden accept="application/pdf,.pdf,.txt,.md,.markdown,.csv,text/plain,text/markdown"
        onChange={(e) => { accept(e.target.files?.[0]); e.target.value = ''; }} />
    </div>
  );
}

function useElapsed(active) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    if (!active) { setSeconds(0); return undefined; }
    const started = Date.now();
    const timer = setInterval(() => setSeconds(Math.round((Date.now() - started) / 1000)), 1000);
    return () => clearInterval(timer);
  }, [active]);
  return seconds;
}

export default function AdvisorMaterialPage() {
  const [course, setCourse] = useState(null);
  const [mode, setMode] = useState('text');
  const [form, setForm] = useState({ title: '', text: '' });
  const [topics, setTopics] = useState([]);
  const [file, setFile] = useState(null);
  const [autoGenerate, setAutoGenerate] = useState(true);
  const [error, setError] = useState('');
  const [fileError, setFileError] = useState('');
  const [toast, setToast] = useState('');
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState('');
  const [editing, setEditing] = useState(null);
  const elapsed = useElapsed(Boolean(busy));
  const materials = usePagedList((page) => peerTutorApi.materials({ page, courseId: course?._id }), [course?._id]);
  const tests = usePagedList((page) => peerTutorApi.tests({ page, courseId: course?._id }), [course?._id]);

  const titleFrom = (name) => name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim().slice(0, 160);
  const hasContent = mode === 'file' ? Boolean(file) : form.text.trim().length >= 50;
  const ready = Boolean(course) && form.title.trim() && topics.length > 0 && hasContent;

  const generate = async (materialId) => {
    setError('');
    setBusy(materialId);
    try {
      const job = await peerTutorApi.generateTest(materialId);
      tests.refresh(1);
      const test = job.status === 'generating'
        ? await pollUntil(() => peerTutorApi.test(job.jobId), (t) => t.status !== 'generating', { attempts: 200, interval: 2500 })
        : await peerTutorApi.test(job.jobId);
      if (test.status === 'failed') throw new Error(test.error || 'Test generation failed.');
      setToast(job.cached ? 'This material already has a test; opening it.' : 'Draft test ready for review.');
      tests.refresh(1);
      setEditing(test._id);
    } catch (err) {
      setError(err.message);
      tests.refresh(1);
    } finally {
      setBusy('');
    }
  };

  const upload = async (event) => {
    event.preventDefault();
    if (!ready) return;
    setError('');
    setUploading(true);
    try {
      let material;
      if (mode === 'file' && file) {
        const data = new FormData();
        data.append('file', file);
        data.append('courseId', course._id);
        data.append('title', form.title);
        data.append('topics', topics.join(', '));
        material = await peerTutorApi.uploadMaterialPdf(data);
      } else {
        material = await peerTutorApi.uploadMaterial({ courseId: course._id, title: form.title, topics: topics.join(', '), text: form.text });
      }
      setForm({ title: '', text: '' });
      setTopics([]);
      setFile(null);
      materials.refresh(1);
      if (autoGenerate && material?._id) {
        setToast('Material uploaded. The AI is writing the test.');
        generate(material._id);
      } else {
        setToast('Material uploaded. Generate a test from it next.');
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setUploading(false);
    }
  };

  const testsByMaterial = new Map(tests.items.map((t) => [String(t.material?._id || ''), t]));

  return (
    <div className="page pt-page">
      <TutorHeader art="material" title="Material & Practice Tests" subtitle="Upload course material; AI drafts a practice test that you edit and approve before students see it." />
      <SuccessToast message={toast} onDismiss={() => setToast('')} />
      {error && <p className="pt-callout is-error" role="alert">{error}</p>}

      <ol className="pt-flow" aria-label="How it works">
        <li><span>1</span>Upload material</li>
        <li><span>2</span>AI drafts a test</li>
        <li><span>3</span>You review and approve</li>
        <li><span>4</span>Students take it</li>
      </ol>

      <div className="pt-material-grid">
        <form className="card pt-section pt-upload" onSubmit={upload} noValidate>
          <h2>Upload material</h2>

          <div className="pt-step">
            <div className="pt-step-head"><span className={`pt-step-dot${course ? ' is-done' : ''}`}>1</span><strong>Course</strong></div>
            {course ? (
              <div className="pt-selected">
                <div><strong>{course.code}</strong><span>{course.name}</span></div>
                <button type="button" className="btn-secondary btn-sm" onClick={() => setCourse(null)}>Change</button>
              </div>
            ) : (
              <CourseSearch id="pt-material-course" label="Find a course" search={peerTutorApi.searchAllCourses} onSelect={setCourse} selectedId={course?._id} />
            )}
          </div>

          <div className="pt-step">
            <div className="pt-step-head"><span className={`pt-step-dot${hasContent ? ' is-done' : ''}`}>2</span><strong>Content</strong></div>
            <div className="pt-segment" role="tablist" aria-label="How to add material">
              <button type="button" role="tab" aria-selected={mode === 'text'} onClick={() => setMode('text')}>Paste text</button>
              <button type="button" role="tab" aria-selected={mode === 'file'} onClick={() => setMode('file')}>Upload a file</button>
            </div>
            {mode === 'file' ? (
              <>
                <FileDrop
                  file={file}
                  onFile={(picked) => { setFile(picked); if (picked && !form.title) setForm((f) => ({ ...f, title: titleFrom(picked.name) })); }}
                  onText={(text, picked) => { setMode('text'); setFile(null); setForm((f) => ({ text, title: f.title || titleFrom(picked.name) })); }}
                  onError={setFileError}
                />
                {fileError && <p className="pt-error" role="alert">{fileError}</p>}
              </>
            ) : (
              <div className="form-group">
                <label htmlFor="pt-text" className="sr-only">Material text</label>
                <textarea id="pt-text" className="form-control pt-textarea" rows={9} maxLength={60000} value={form.text}
                  placeholder="Paste lecture notes, a chapter summary or revision sheet…"
                  onChange={(e) => setForm({ ...form, text: e.target.value })} />
                <span className={`pt-counter${form.text.trim().length >= 50 ? ' is-ok' : ''}`}>
                  {form.text.trim().split(/\s+/).filter(Boolean).length} words{form.text.trim().length < 50 ? ' · at least 50 characters' : ''}
                </span>
              </div>
            )}
          </div>

          <div className="pt-step">
            <div className="pt-step-head"><span className={`pt-step-dot${form.title.trim() && topics.length ? ' is-done' : ''}`}>3</span><strong>Title and topics</strong></div>
            <div className="form-group">
              <label htmlFor="pt-title">Title</label>
              <input id="pt-title" className="form-control" required maxLength={160} value={form.title} placeholder="e.g. Week 5 revision notes"
                onChange={(e) => setForm({ ...form, title: e.target.value })} />
            </div>
            <div className="form-group">
              <label htmlFor="pt-topics">Topics <span className="pt-muted">· press Enter after each</span></label>
              <TopicInput topics={topics} onChange={setTopics} />
            </div>
          </div>

          <label className="pt-toggle">
            <input type="checkbox" checked={autoGenerate} onChange={(e) => setAutoGenerate(e.target.checked)} />
            <span className="pt-toggle-track" aria-hidden="true" />
            Generate a practice test right after uploading
          </label>

          <button type="submit" className="btn-primary pt-submit" disabled={!ready || uploading}>
            {uploading ? 'Uploading…' : autoGenerate ? 'Upload and generate test' : 'Upload material'}
          </button>
          {!ready && <p className="pt-muted pt-hint">Pick a course, add material, a title and at least one topic.</p>}
        </form>

        <div className="pt-side">
          <section className="card pt-section">
            <div className="pt-section-head">
              <h2>Materials{course ? ` · ${course.code}` : ''}</h2>
              <span className="pt-count">{materials.items.length}</span>
            </div>
            {materials.error && <p className="pt-error" role="alert">{materials.error}</p>}
            {materials.loading ? <LoadingState label="Loading materials" compact /> : (
              <ul className="pt-list">
                {materials.items.map((m) => {
                  const test = testsByMaterial.get(String(m._id));
                  const writing = busy === m._id || test?.status === 'generating';
                  return (
                    <li key={m._id} className={`pt-material${writing ? ' is-writing' : ''}`}>
                      <div className="pt-material-main">
                        <small>{m.course?.code} · {formatDateTime(m.createdAt)}</small>
                        <strong>{m.title}</strong>
                        <div className="pt-chips">{(m.topics || []).map((t) => <span key={t} className="pt-chip">{t}</span>)}</div>
                      </div>
                      {writing ? (
                        <div className="pt-ai-writing" role="status">
                          <span className="pt-ai-dots" aria-hidden="true"><i /><i /><i /></span>
                          AI is writing the test{busy === m._id && elapsed > 0 ? ` · ${elapsed}s` : '…'}
                        </div>
                      ) : (
                        <button type="button" className={test?.status === 'failed' || !test ? 'btn-primary btn-sm' : 'btn-secondary btn-sm'}
                          disabled={Boolean(busy)} onClick={() => generate(m._id)}>
                          {test?.status === 'failed' ? 'Try again' : test ? 'Open test' : 'Generate test'}
                        </button>
                      )}
                    </li>
                  );
                })}
                {materials.items.length === 0 && (
                  <li className="pt-empty">No material yet. Upload notes on the left and the AI will draft a test.</li>
                )}
              </ul>
            )}
            {materials.totalPages > 1 && <ExtraHoursPagination page={materials.page} totalPages={materials.totalPages} onPageChange={materials.setPage} />}
          </section>

          <section className="card pt-section">
            <div className="pt-section-head">
              <h2>Practice tests</h2>
              <span className="pt-count">{tests.items.length}</span>
            </div>
            {tests.error && <p className="pt-error" role="alert">{tests.error}</p>}
            <ul className="pt-list">
              {tests.items.map((t) => (
                <li key={t._id} className="pt-material">
                  <div className="pt-material-main">
                    <small>{t.course?.code} · {SHORT_SOURCE[t.source] || 'In progress'}</small>
                    <strong>{t.material?.title || 'Untitled material'}</strong>
                    <span className={`pt-status is-${t.status}`}>{STATUS_LABELS[t.status] || t.status}</span>
                  </div>
                  <button type="button" className={t.status === 'draft' ? 'btn-primary btn-sm' : 'btn-secondary btn-sm'}
                    disabled={t.status === 'generating'} onClick={() => setEditing(t._id)}>
                    {t.status === 'draft' ? 'Review' : 'View'}
                  </button>
                </li>
              ))}
              {tests.items.length === 0 && <li className="pt-empty">No tests yet.</li>}
            </ul>
            {tests.totalPages > 1 && <ExtraHoursPagination page={tests.page} totalPages={tests.totalPages} onPageChange={tests.setPage} />}
          </section>
        </div>
      </div>
      {editing && (
        <TestEditor testId={editing} onClose={() => setEditing(null)}
          onSaved={(message) => { setToast(message); setEditing(null); tests.refresh(); }} />
      )}
    </div>
  );
}
