import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import Badge from '../components/common/Badge';
import Modal from '../components/common/Modal';
import DeleteConfirmation from '../components/common/DeleteConfirmation';
import apiClient from '../services/apiClient';
import {
  createGraduationPlan,
  deleteGraduationPlan,
  getGraduationPlan,
  getStudentGraduationStatus,
  listMyExitExams,
  requestExitExam,
  submitGraduationPlan,
  updateGraduationPlan,
} from '../services/graduationService';
import './GraduationPlanBuilder.css';
import PageHero from '../components/common/PageHero';
import LoadingState from '../components/common/LoadingState';

// Requirements 103-108: the Advisor creates a graduation plan assigning every
// remaining course to the next Winter/Spring/Summer terms, keeps unfinished
// work as a private draft, updates and deletes drafts, submits a finalized
// plan, and requests an exit exam for a single unplaceable failed course.
const apiErrorMessage = (error, fallback) =>
  error?.response?.data?.message || error?.message || fallback;

const termLabel = (term) => `${term.season} ${term.academicYear}`;

const EXAM_BADGE = { Pending: 'upcoming', Approved: 'active', Rejected: 'elective' };

export default function GraduationPlanBuilder() {
  const { planId } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();

  const [students, setStudents] = useState([]);
  const [studentId, setStudentId] = useState(searchParams.get('student') || '');
  const [studentSearch, setStudentSearch] = useState(searchParams.get('student') || '');
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [status, setStatus] = useState(null); // builder data
  const [plan, setPlan] = useState(null); // loaded draft/submitted plan
  const [termChoices, setTermChoices] = useState([]); // three term slots (termKey or '')
  const [placements, setPlacements] = useState({}); // courseId -> termKey
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [validationErrors, setValidationErrors] = useState([]);
  const [examModalOpen, setExamModalOpen] = useState(false);
  const [draftToDelete, setDraftToDelete] = useState(null);
  const [examReason, setExamReason] = useState('');
  const [examError, setExamError] = useState('');
  const [exams, setExams] = useState([]);
  const [roadmapUserId, setRoadmapUserId] = useState(null);
  const readOnly = Boolean(plan && plan.status !== 'Draft');

  // Advisee picker (depends on Req 53: pick an advising student).
  useEffect(() => {
    let active = true;
    apiClient
      .get('/advisor/students', { params: { page: 1, limit: 100 } })
      .then(({ data }) => {
        if (!active) return;
        const list = (data?.data?.students || data?.data || []).map((s) => ({
          id: s.studentId,
          userId: s.userId || s.user?._id || s.user?.id || null,
          fullName: s.fullName || s.studentId,
          email: s.email || '',
          major: s.major || '',
          currentSemester: s.currentSemester,
          label: `${s.fullName || s.studentId} — ${s.studentId}`,
        }));
        setStudents(list);
        if (studentId) {
          const matched = list.find((s) => String(s.id) === String(studentId));
          if (matched) setStudentSearch(matched.label);
        }
      })
      .catch(() => active && setStudents([]));
    return () => {
      active = false;
    };
  }, []);

useEffect(() => {
  const sid = plan?.student?.studentId || studentId;
  if (!sid) {
    setRoadmapUserId(null);
    return undefined;
  }
  let active = true;
  apiClient
    .get(`/advisor/students/${encodeURIComponent(sid)}`)
    .then(({ data }) => {
      if (active) setRoadmapUserId(data?.data?.userId || null);
    })
    .catch(() => {
      if (active) setRoadmapUserId(null);
    });
  return () => {
    active = false;
  };
}, [studentId, plan]);


  const filteredStudents = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    if (!q) return students;
    return students.filter(
      (s) =>
        String(s.id || '').toLowerCase().includes(q) ||
        String(s.fullName || '').toLowerCase().includes(q) ||
        String(s.email || '').toLowerCase().includes(q) ||
        String(s.label || '').toLowerCase().includes(q),
    );
  }, [students, studentSearch]);

  const selectedStudentObj = useMemo(
    () => students.find((s) => String(s.id) === String(studentId)) || null,
    [students, studentId],
  );

  const handleSelectStudent = (s) => {
    setStudentId(s.id);
    setStudentSearch(s.label);
    setShowSuggestions(false);
  };

  const handleStudentSearchSubmit = (e) => {
    if (e) e.preventDefault();
    const q = studentSearch.trim();
    if (!q) return;
    const lower = q.toLowerCase();
    const exactOrFirst =
      students.find(
        (s) =>
          String(s.id || '').toLowerCase() === lower ||
          String(s.fullName || '').toLowerCase() === lower ||
          String(s.email || '').toLowerCase() === lower ||
          String(s.label || '').toLowerCase() === lower,
      ) || filteredStudents[0];
    if (exactOrFirst) {
      handleSelectStudent(exactOrFirst);
    } else {
      setStudentId(q);
      setShowSuggestions(false);
    }
  };

  const refreshExams = useCallback(async (targetStudentId) => {
    const sid = targetStudentId || studentId;
    if (!sid) {
      setExams([]);
      return;
    }
    try {
      const res = await listMyExitExams();
      setExams((res?.data?.requests || []).filter((r) => r.student?.id &&
        String(r.student.studentId) === String(sid)));
    } catch {
      setExams([]);
    }
  }, [studentId]);

  // Load builder data (and the plan itself when editing).
  useEffect(() => {
    let active = true;
    async function load() {
      if (!studentId && !planId) {
        if (active) {
          setStatus(null);
          setPlan(null);
        }
        return;
      }
      setLoading(true);
      setError('');
      setValidationErrors([]);
      try {
        let loaded = null;
        let resolvedStudentId = studentId;

        if (planId) {
          const planRes = await getGraduationPlan(planId);
          loaded = planRes?.data?.plan || null;
          if (!active) return;
          setPlan(loaded);
          resolvedStudentId = String(loaded?.student?.studentId || studentId || '');
          if (resolvedStudentId && resolvedStudentId !== studentId) {
            setStudentId(resolvedStudentId);
          }
        }

        if (!resolvedStudentId) {
          if (active) setStatus(null);
          return;
        }

        const remainingRes = await getStudentGraduationStatus(resolvedStudentId);
        const data = remainingRes?.data;
        if (!active) return;
        setStatus(data);
        const defaultTerms = (data?.nextTerms || []).map((t) => t.termKey);

        if (planId && loaded) {
          const chosen = (loaded?.terms || []).map(termLabel);
          const pad = [...chosen, ...defaultTerms].filter((v, i, a) => v && a.indexOf(v) === i);
          setTermChoices([pad[0] || '', pad[1] || '', pad[2] || '']);
          const map = {};
          (loaded?.assignments || []).forEach((item) => {
            map[item.courseId] = item.termKey;
          });
          setPlacements(map);
        } else if (!planId) {
          setPlan(null);
          setTermChoices([defaultTerms[0] || '', defaultTerms[1] || '', defaultTerms[2] || '']);
          setPlacements({});
        }
        refreshExams(resolvedStudentId);
      } catch (err) {
        if (active) setError(apiErrorMessage(err, 'Failed to load graduation requirements.'));
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [studentId, planId]);

  const effectiveStudentId = plan?.student?.studentId || studentId;

 
  const payload = useMemo(() => {
    const terms = termChoices
      .filter(Boolean)
      .map((key) => {
        const [season, ...rest] = key.split(' ');
        return { season, academicYear: rest.join(' ') };
      });
    const assignments = Object.entries(placements)
      .filter(([, key]) => key)
      .map(([courseId, key]) => {
        const [season, ...rest] = key.split(' ');
        return { courseId, season, academicYear: rest.join(' ') };
      });
    return { terms, assignments };
  }, [termChoices, placements]);

  const hoursByTerm = useMemo(() => {
    const totals = {};
    const courseById = new Map((status?.remainingCourses || []).map((c) => [c.id, c]));
    Object.entries(placements).forEach(([courseId, key]) => {
      if (!key || !courseById.has(courseId)) return;
      totals[key] = (totals[key] || 0) + (Number(courseById.get(courseId).creditHours) || 0);
    });
    return totals;
  }, [placements, status]);

  const limitFor = useCallback(
    (key) => {
      const term = (status?.nextTerms || []).find((t) => t.termKey === key);
      return term ? term.creditLimit : null;
    },
    [status],
  );

  const examCandidates = status?.failedRemainingCourses || [];
  const pendingExamFor = (courseId) =>
    exams.some((e) => String(e.course?.id) === String(courseId) && e.status === 'Pending');
  const approvedExamFor = (courseId) =>
    exams.find((e) => String(e.course?.id) === String(courseId) && e.status === 'Approved');

  async function saveDraft() {
    if (!effectiveStudentId) return null;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      if (plan) {
        const res = await updateGraduationPlan(plan.id, payload);
        setPlan(res?.data?.plan);
        setNotice('Draft saved. It stays private to you until it is submitted.');
        return res?.data?.plan;
      }
      const res = await createGraduationPlan({ studentId: effectiveStudentId, ...payload });
      const created = res?.data?.plan;
      setPlan(created);
      setNotice('Draft created. It is private to you — the Coordinator and the student cannot see it yet.');
      navigate(`/graduation/${created.id}?student=${encodeURIComponent(effectiveStudentId)}`, { replace: true });
      return created;
    } catch (err) {
      setError(apiErrorMessage(err, 'Failed to save the draft plan.'));
      return null;
    } finally {
      setSaving(false);
    }
  }

  async function submit() {
    const saved = await saveDraft();
    const target = saved || plan;
    if (!target) return;
    setValidationErrors([]);
    try {
      const res = await submitGraduationPlan(target.id);
      setPlan(res?.data?.plan);
      setNotice('Graduation plan submitted. It is now read-only and awaits the Coordinator.');
    } catch (err) {
      const errors = err?.response?.data?.data?.errors;
      if (Array.isArray(errors)) {
        setValidationErrors(errors);
        setError('');
      } else {
        setError(apiErrorMessage(err, 'Failed to submit the graduation plan.'));
      }
    }
  }

  async function removeDraft() {
    await deleteGraduationPlan(draftToDelete.id);
    navigate('/graduation');
  }

  async function sendExamRequest() {
    const [course] = examCandidates;
    if (!course || !effectiveStudentId) return;
    if (!examReason.trim()) {
      setExamError('Explain why the course cannot be placed in the next term.');
      return;
    }
    setSaving(true);
    try {
      await requestExitExam(effectiveStudentId, { courseId: course.id, reason: examReason.trim() });
      setExamModalOpen(false);
      setExamReason('');
      setExamError('');
      setNotice(`Exit-exam requested for ${course.code}; it is now pending the Coordinator's decision.`);
      refreshExams();
    } catch (err) {
      setExamError(apiErrorMessage(err, 'Failed to submit the exit-exam request.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="page gb-page">
      <Link to="/graduation" className="records-back-link">
        ← Back to graduation plans
      </Link>
      <PageHero
        eyebrow="Graduation plan"
        title={plan ? (plan.status === 'Draft' ? 'Edit draft' : 'Submitted plan (read-only)') : 'New plan'}
        subtitle="Place every remaining course into a future term, then save the draft or submit it."
        actions={plan?.status === 'Draft' ? (
          <button type="button" className="btn-danger" onClick={() => setDraftToDelete(plan)} disabled={saving}>
            Delete draft
          </button>
        ) : null}
      />

      {planId && (plan?.student || status?.student) && (
        <div className="gb-student">
          <label>Advising student</label>
          <p className="gb-student-selected-hint" style={{ fontSize: '0.95rem', margin: 0 }}>
            <strong>{plan?.student?.fullName || status?.student?.fullName || effectiveStudentId}</strong>{' '}
            ({plan?.student?.studentId || status?.student?.studentId || effectiveStudentId}
            {(plan?.student?.major || status?.student?.major) ? ` · ${plan?.student?.major || status?.student?.major}` : ''})
          </p>
        </div>
      )}

      {!planId && (
        <div className="gb-student">
          <label htmlFor="gb-student">Advising student (search by ID, name or GUC email)</label>
          <div className="gb-student-search-row">
            <div className="gb-student-search-wrap">
              <input
                id="gb-student"
                type="search"
                className="filter-control"
                placeholder="e.g. 64-12345, Alice Smith, or Farida Nasser…"
                value={studentSearch}
                disabled={readOnly}
                onFocus={() => setShowSuggestions(true)}
                onBlur={() => setTimeout(() => setShowSuggestions(false), 180)}
                onChange={(e) => {
                  setStudentSearch(e.target.value);
                  setShowSuggestions(true);
                  if (!e.target.value.trim()) {
                    setStudentId('');
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    handleStudentSearchSubmit(e);
                  }
                }}
              />
              {showSuggestions && !readOnly && filteredStudents.length > 0 && (
                <ul className="gb-student-suggestions" role="listbox">
                  {filteredStudents.slice(0, 12).map((s) => (
                    <li
                      key={s.id}
                      role="option"
                      aria-selected={String(s.id) === String(studentId)}
                      className={`gb-student-suggestion-item${String(s.id) === String(studentId) ? ' is-selected' : ''}`}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        handleSelectStudent(s);
                      }}
                    >
                      <div className="gb-student-suggestion-main">
                        <strong>{s.fullName}</strong>
                        <span className="gb-student-suggestion-id">{s.id}</span>
                      </div>
                      <span className="gb-student-suggestion-meta">
                        {[s.major, s.currentSemester ? `Sem ${s.currentSemester}` : null, s.email]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <button
              type="button"
              className="btn-primary"
              disabled={readOnly}
              onClick={handleStudentSearchSubmit}
            >
              Search
            </button>
          </div>
          {selectedStudentObj && (
            <p className="gb-student-selected-hint">
              Selected: <strong>{selectedStudentObj.fullName}</strong> ({selectedStudentObj.id}
              {selectedStudentObj.major ? ` · ${selectedStudentObj.major}` : ''})
            </p>
          )}
        </div>
      )}

      {error && <div className="gb-feedback gb-feedback-error">{error}</div>}
      {notice && <div className="gb-feedback gb-feedback-ok">{notice}</div>}

      {loading && <LoadingState className="gb-loading" label="Loading graduation requirements" />}

      {status && !loading && (
        <>
          <div className="gb-terms-grid">
            {[0, 1, 2].map((index) => {
              const key = termChoices[index] || '';
              const limit = key ? limitFor(key) : null;
              const hours = key ? hoursByTerm[key] || 0 : 0;
              const over = limit !== null && hours > limit;
              return (
                <div key={index} className={`gb-term-slot${over ? ' gb-term-over' : ''}`}>
                  <div className="gb-term-head">
                    <span className="gb-term-index">Term {index + 1}</span>
                    <select
                      className="form-control"
                      value={key}
                      disabled={readOnly}
                      onChange={(e) => {
                        const next = [...termChoices];
                        next[index] = e.target.value;
                        setTermChoices(next);
                      }}
                    >
                      <option value="">—</option>
                      {(status.nextTerms || []).map((t) => (
                        <option key={t.termKey} value={t.termKey} disabled={termChoices.includes(t.termKey) && termChoices[index] !== t.termKey}>
                          {t.termKey}
                        </option>
                      ))}
                    </select>
                  </div>
                  <p className="gb-term-hours">
                    {key ? `${hours} / ${limit ?? '—'} credit hours` : 'No term selected'}
                  </p>
                  <ul className="gb-term-courses">
                    {Object.entries(placements)
                      .filter(([, value]) => value === key && key)
                      .map(([courseId]) => {
                        const course = status.remainingCourses.find((c) => c.id === courseId);
                        return course ? (
                          <li key={courseId}>
                            {course.code} <span className="gb-cell-sub">({course.creditHours}h)</span>
                          </li>
                        ) : null;
                      })}
                  </ul>
                </div>
              );
            })}
          </div>

          <h2 className="gb-section-title">
            Remaining courses{' '}
            <span className="gb-cell-sub">
              {status.remainingCourses.length} course(s) · {status.remainingHours} credit hours
            </span>
          </h2>
          <div className="gb-table-wrap">
            <table className="gb-table">
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Course</th>
                  <th>Hours</th>
                  <th>Offered in</th>
                  <th>Status</th>
                  <th>Place in term</th>
                </tr>
              </thead>
              <tbody>
                {status.remainingCourses.map((course) => (
                  <tr key={course.id} className={!placements[course.id] ? 'gb-row-unplaced' : ''}>
                    <td>
                      <strong>{course.code}</strong>
                    </td>
                    <td>{course.name}</td>
                    <td>{course.creditHours}</td>
                    <td>{course.allowedSeasons.length ? course.allowedSeasons.join(', ') : '—'}</td>
                    <td>
                      {course.failed ? (
                        <Badge variant="elective">Failed</Badge>
                      ) : (
                        <Badge variant="upcoming">Unattempted</Badge>
                      )}
                      {approvedExamFor(course.id) && <Badge variant="active">Exit exam approved</Badge>}
                      {pendingExamFor(course.id) && <Badge variant="core">Exit exam pending</Badge>}
                    </td>
                    <td>
                      <select
                        className="form-control"
                        value={placements[course.id] || ''}
                        disabled={readOnly}
                        onChange={(e) => setPlacements((prev) => ({ ...prev, [course.id]: e.target.value }))}
                      >
                        <option value="">Not assigned</option>
                        {termChoices.filter(Boolean).map((key) => (
                          <option key={key} value={key}>
                            {key}
                          </option>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {validationErrors.length > 0 && (
            <div className="gb-validation">
              <h3>Resolve before submitting</h3>
              <ul>
                {validationErrors.map((item, i) => (
                  <li key={i}>{item.message}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="gb-actions">
            {roadmapUserId && (
              <Link
                to={`/roadmap/${roadmapUserId}`}
                state={{
                  back: {
                    to: `${location.pathname}${location.search}`,
                    label: '← Back to graduation plan',
                  },
                }}
                className="btn-secondary"
              >
                View roadmap
              </Link>
            )}
            <button type="button" className="btn-secondary" onClick={saveDraft} disabled={saving || readOnly}>
              {plan ? 'Update private draft' : 'Save as private draft'}
            </button>
            <button
              type="button"
              className="btn-primary"
              onClick={submit}
              disabled={saving || readOnly}
            >
              Submit plan
            </button>
          </div>

          <div className="gb-exam-panel">
            <h3 className="gb-section-title">Exit exam</h3>
            {examCandidates.length === 1 ? (
              <div className="gb-exam-eligible">
                <p>
                  <strong>{examCandidates[0].code} — {examCandidates[0].name}</strong> is the student's only
                  remaining failed course.
                  {(() => {
                    const course = status.remainingCourses.find((c) => String(c.id) === String(examCandidates[0].id));
                    return course && course.allowedSeasons.length === 0
                      ? ' It is not offered in Winter/Spring/Summer at all.'
                      : '';
                  })()}
                </p>
                {exams.filter((e) => String(e.course?.id) === String(examCandidates[0].id)).length === 0 && (
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => setExamModalOpen(true)}
                    disabled={readOnly}
                  >
                    Request exit exam
                  </button>
                )}
              </div>
            ) : (
              <p className="muted">
                An exit exam can only be requested when the student has exactly one remaining failed course
                (currently {examCandidates.length}).
              </p>
            )}
            {exams.length > 0 && (
              <ul className="gb-exam-list">
                {exams.map((exam) => (
                  <li key={exam.id}>
                    <Badge variant={EXAM_BADGE[exam.status] || 'core'}>{exam.status}</Badge>{' '}
                    <strong>{exam.course?.code}</strong> — requested {new Date(exam.createdAt).toLocaleDateString('en-GB')}
                    {exam.responseNote ? (
                      <span className="gb-cell-sub"> · Coordinator: {exam.responseNote}</span>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}

      {draftToDelete && (
        <DeleteConfirmation title="Delete graduation draft" confirmLabel="Delete draft"
          onCancel={() => setDraftToDelete(null)} onConfirm={removeDraft}>
          Delete this private graduation plan draft?
        </DeleteConfirmation>
      )}

      <Modal isOpen={examModalOpen} onClose={() => setExamModalOpen(false)} title="Request an exit exam">
        <div className="gb-exam-modal">
          <p className="muted">
            Explain why {examCandidates[0]?.code} cannot be placed in the next Winter, Spring or Summer term
            (e.g. the course is not offered, or no valid placement remains).
          </p>
          <textarea
            className="form-control"
            rows={4}
            value={examReason}
            onChange={(e) => setExamReason(e.target.value)}
            placeholder="Reason for the exit-exam request…"
          />
          {examError && <p className="gb-feedback gb-feedback-error">{examError}</p>}
          <div className="gb-exam-modal-actions">
            <button type="button" className="btn-secondary" onClick={() => setExamModalOpen(false)}>
              Cancel
            </button>
            <button type="button" className="btn-primary" onClick={sendExamRequest} disabled={saving}>
              Submit request
            </button>
          </div>
        </div>
      </Modal>
    </section>
  );
}