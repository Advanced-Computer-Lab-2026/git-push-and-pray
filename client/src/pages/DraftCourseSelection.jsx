import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import Badge from '../components/common/Badge';
import BachelorProjectPanel from '../components/advising/BachelorProjectPanel';
import {
  addNonMandatoryCourse,
  getDraftCourseSelection,
  openDraftSchedule,
  removeDraftCourse,
  saveDraftSchedule,
  selectMandatoryCourses,
} from '../services/mandatoryCourseSelectionService';
import { termService } from '../services/termService';
import './DraftCourseSelection.css';
import PageHero from '../components/common/PageHero';
import LoadingState from '../components/common/LoadingState';
import SuccessToast from '../components/common/SuccessToast';

// Req 63: Advisor / Coordinator selects mandatory courses (and checks credit-hour allowance)
// for an advising student's draft schedule.

const apiErrorMessage = (error, fallback) =>
  error?.response?.data?.message || error?.message || fallback;

export default function DraftCourseSelection() {
  const { studentId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const termId = params.get('termId');
  const [terms, setTerms] = useState([]);

  const [lookupInput, setLookupInput] = useState(studentId || '');
  const [data, setData] = useState(null);
  const [checkedIds, setCheckedIds] = useState([]);
  const [loading, setLoading] = useState(Boolean(studentId));
  const [busyAction, setBusyAction] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (studentId && params.get('autobuild') === '1') {
      const qs = termId ? `?termId=${encodeURIComponent(termId)}` : '';
      navigate(`/auto-builder/${studentId}${qs}`, { replace: true });
    }
  }, [navigate, params, studentId, termId]);

  const backTarget = location.state?.back?.to || '/advisors/courses';
  const backLabel = location.state?.back?.label || '← Back to Mandatory Courses';

  const applyServerState = useCallback((payload) => {
    setData(payload);
    const initiallySelected = (payload?.mandatoryCandidates || [])
      .filter((c) => c.selected)
      .map((c) => c.courseId);
    setCheckedIds(initiallySelected);
  }, []);

  const loadSelection = useCallback(async () => {
    if (!studentId) {
      setLoading(false);
      setData(null);
      setCheckedIds([]);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const res = termId ? await getDraftCourseSelection(studentId, termId) : await getDraftCourseSelection(studentId);
      applyServerState(res?.data || null);
    } catch (err) {
      setData(null);
      setError(apiErrorMessage(err, 'Failed to load draft course selection.'));
    } finally {
      setLoading(false);
    }
  }, [studentId, termId, applyServerState]);

  useEffect(() => {
    if (!studentId) return;
    let active = true;
    termService.getTerms()
      .then(({ data: items }) => { if (active) setTerms(items); })
      .catch(() => { if (active) setTerms([]); });
    return () => { active = false; };
  }, [studentId]);

  useEffect(() => {
    setLookupInput(studentId || '');
    loadSelection();
  }, [studentId, loadSelection]);

  const handleLookupSubmit = (event) => {
    event.preventDefault();
    const trimmed = lookupInput.trim();
    if (!trimmed) {
      setError('Enter a GUC student ID or record ID to load a student draft.');
      return;
    }
    setError('');
    setNotice('');
    navigate(`/draft-courses/${encodeURIComponent(trimmed)}`, {
      state: location.state,
    });
  };

  const checkedSet = useMemo(() => new Set(checkedIds), [checkedIds]);
  const mandatoryCandidates = data?.mandatoryCandidates || [];
  const availableNonMandatory = data?.availableNonMandatoryCourses || [];
  const selectedCourses = data?.schedule?.selectedCourses || [];
  const allowance = data?.creditAllowance || null;
  const editable = data?.schedule?.editable !== false;

  const previewMandatoryHours = useMemo(
    () =>
      mandatoryCandidates.reduce(
        (sum, c) => (checkedSet.has(c.courseId) ? sum + (Number(c.creditHours) || 0) : sum),
        0,
      ),
    [mandatoryCandidates, checkedSet],
  );

  const previewTotalHours = useMemo(() => {
    if (!allowance) return 0;
    return (
      previewMandatoryHours +
      (Number(allowance.nonMandatoryHours) || 0) +
      (Number(allowance.bachelorProjectHours) || 0)
    );
  }, [allowance, previewMandatoryHours]);

  const previewExceedsLimit = Boolean(allowance && previewTotalHours > allowance.maxAllowedHours);

  const toggleMandatory = (courseId) => {
    setNotice('');
    setError('');
    setCheckedIds((prev) =>
      prev.includes(courseId) ? prev.filter((id) => id !== courseId) : [...prev, courseId],
    );
  };

  const handleSaveMandatory = async () => {
    if (!studentId || !data) return;
    setBusyAction('save-mandatory');
    setError('');
    setNotice('');
    try {
      const res = await selectMandatoryCourses(studentId, checkedIds, data.term?.id || null);
      applyServerState(res?.data || null);
      setNotice('Mandatory course selection saved to the draft schedule.');
    } catch (err) {
      setError(apiErrorMessage(err, 'Could not save mandatory course selection.'));
    } finally {
      setBusyAction('');
    }
  };

  const handleOpenDraft = async () => {
    setBusyAction('open-draft');
    setError('');
    setNotice('');
    try {
      const res = await openDraftSchedule(studentId, data.term.id);
      applyServerState(res.data);
      setNotice('Draft schedule opened.');
    } catch (err) {
      setError(apiErrorMessage(err, 'Could not open the draft schedule.'));
    } finally {
      setBusyAction('');
    }
  };

  const handleSaveDraft = async () => {
    setBusyAction('save-draft');
    setError('');
    setNotice('');
    try {
      const hasPendingSelection = mandatoryCandidates.some((course) => Boolean(course.selected) !== checkedSet.has(course.courseId));
      const res = hasPendingSelection
        ? await selectMandatoryCourses(studentId, checkedIds, data.term.id)
        : await saveDraftSchedule(studentId, data.term.id);
      applyServerState(res.data);
      setNotice('Draft saved. Open this student and term to continue editing.');
    } catch (err) {
      setError(apiErrorMessage(err, 'Could not save the draft schedule.'));
    } finally {
      setBusyAction('');
    }
  };

  const handleAddNonMandatory = async (course) => {
    if (!studentId || !data) return;
    setBusyAction(`add-${course.courseId}`);
    setError('');
    setNotice('');
    try {
      const res = await addNonMandatoryCourse(studentId, {
        courseId: course.courseId,
        offeringId: course.offeringId,
        termId: data.term?.id || null,
      });
      applyServerState(res?.data || null);
      setNotice(`Added ${course.code} to the draft schedule.`);
    } catch (err) {
      setError(apiErrorMessage(err, `Could not add ${course.code}.`));
    } finally {
      setBusyAction('');
    }
  };

  const handleRemoveCourse = async (courseId, code) => {
    if (!studentId) return;
    setBusyAction(`remove-${courseId}`);
    setError('');
    setNotice('');
    try {
      const res = await removeDraftCourse(studentId, courseId, data.term?.id);
      applyServerState(res?.data || null);
      setNotice(`Removed ${code || 'course'} from the draft schedule.`);
    } catch (err) {
      setError(apiErrorMessage(err, `Could not remove ${code || 'course'}.`));
    } finally {
      setBusyAction('');
    }
  };

  return (
    <section className="page dcs-page">
      <PageHero
        title="Draft Course Selection"
        subtitle="Build a draft within the student’s credit-hour allowance."
        actions={<Link to={backTarget}>{backLabel}</Link>}
      />

      <section className="dcs-workspace" aria-label="Advising student draft">
        <div className="dcs-workspace-controls">
          <form className="dcs-lookup-form" onSubmit={handleLookupSubmit}>
            <div className="dcs-lookup-field">
              <label htmlFor="dcs-student-lookup">Advising Student ID</label>
              <input
                id="dcs-student-lookup"
                type="text"
                className="form-control"
                value={lookupInput}
                onChange={(e) => setLookupInput(e.target.value)}
                placeholder="e.g. 64-12345"
              />
            </div>
            <button type="submit" className="btn-primary" disabled={loading || Boolean(busyAction)}>
              {studentId ? 'Switch student' : 'Load student draft'}
            </button>
          </form>
          {!loading && data && terms.length > 0 && (
            <div className="dcs-lookup-field dcs-term-field">
              <label htmlFor="draft-term">Academic term</label>
              <select id="draft-term" className="form-control" value={data.term?.id || ''}
                disabled={Boolean(busyAction)}
                onChange={(event) => {
                  setNotice('');
                  setParams({ termId: event.target.value });
                }}
              >
                {terms.map((term) => (
                  <option key={term._id} value={term._id}>{term.season} {term.academicYear}</option>
                ))}
              </select>
            </div>
          )}
        </div>

        {error && (
          <div className="dcs-feedback dcs-feedback--error" role="alert">
            <span>{error}</span>
            {studentId && (
              <button type="button" className="btn-secondary btn-sm" onClick={loadSelection}>
                Retry
              </button>
            )}
          </div>
        )}

        {loading && <LoadingState as="p" compact label="Loading draft course selection" />}

        {!loading && data && (
          <section className="dcs-summary" aria-labelledby="dcs-student-summary-title">
            <div className="dcs-summary-header">
              <div>
                <h2 id="dcs-student-summary-title">
                  {data.student.fullName} ({data.student.studentId})
                </h2>
                <p className="dcs-panel-subtitle">
                  {data.student.major || 'Undecided'} · Semester {data.student.currentSemester ?? '—'} ·{' '}
                  {data.student.academicStanding}
                  {data.student.gpa !== null && data.student.gpa !== undefined ? ` (GPA ${data.student.gpa})` : ''}
                  {data.term && terms.length === 0 ? ` · ${data.term.label}` : ''}
                </p>
              </div>
              <div className="dcs-badges">
                <Badge variant={data.schedule.editable ? 'elective' : 'active'}>
                  Schedule: {data.schedule.status.replace(/_/g, ' ')}
                </Badge>
                {allowance.isProbationReduced && (
                  <Badge variant="upcoming">Probation: 25% reduced (rounded up)</Badge>
                )}
              </div>
            </div>

            {data.schedulingPreferences && (
              <div className={data.schedulingPreferences.preferences.length ? 'dcs-preferences' : 'dcs-preferences dcs-preferences--empty'}>
                <h3>Scheduling preferences</h3>
                {data.schedulingPreferences.lastUpdatedAt && (
                  <p>Updated {new Date(data.schedulingPreferences.lastUpdatedAt).toLocaleString()}</p>
                )}
                {data.schedulingPreferences.preferences.length === 0 ? <p>No preferences submitted for this term.</p> : (
                  <ul>
                    {data.schedulingPreferences.preferences.map((preference) => (
                      <li key={preference.priority}>
                        <strong>Priority {preference.priority}</strong>
                        <ul>
                          {[
                            ['Preferred days', preference.preferredDays],
                            ['Avoided days', preference.avoidedDays],
                            ['Preferred times', preference.preferredTimeRanges?.map(({ start, end }) => `${start}–${end}`)],
                            ['Avoided times', preference.avoidedTimeRanges?.map(({ start, end }) => `${start}–${end}`)],
                            ['Preferred groups', preference.preferredGroups],
                            ['Desired days off', preference.desiredDaysOff],
                          ].filter(([, values]) => values?.length).map(([label, values]) => (
                            <li key={label}>{label} — {values.join(', ')}</li>
                          ))}
                          {preference.note && <li>{preference.note}</li>}
                        </ul>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {!editable && (
              <div className="dcs-feedback dcs-feedback--warning" role="status">
                <span>
                  This schedule is currently <strong>{data.schedule.status.replace(/_/g, ' ')}</strong> and cannot be modified. Reopen it from Schedule Validation to edit courses.
                </span>
              </div>
            )}

            <dl className="dcs-metrics" aria-label="Credit-hour allowance">
              <div className="dcs-metric">
                <dt className="dcs-metric-label">Standard Allowance</dt>
                <dd className="dcs-metric-value">{allowance.standardAllowance} hrs</dd>
              </div>
              <div className="dcs-metric">
                <dt className="dcs-metric-label">Approved Extra Hours</dt>
                <dd className="dcs-metric-value">+{allowance.approvedExtraHours} hrs</dd>
              </div>
              {(data.bachelorProject || allowance.bachelorProjectHours > 0) && (
                <div className="dcs-metric">
                  <dt className="dcs-metric-label">Bachelor Project</dt>
                  <dd className="dcs-metric-value">
                    {data.bachelorProject?.creditHours ?? allowance.bachelorProjectHours} hrs
                    {data.bachelorProject?.code ? ` (${data.bachelorProject.code})` : ''}
                  </dd>
                </div>
              )}
              <div className="dcs-metric">
                <dt className="dcs-metric-label">Max Allowed</dt>
                <dd className="dcs-metric-value">{allowance.maxAllowedHours} hrs</dd>
              </div>
              <div className="dcs-metric">
                <dt className="dcs-metric-label">Selected</dt>
                <dd className={`dcs-metric-value${previewExceedsLimit ? ' is-over' : ''}`}>
                  {previewTotalHours} hrs
                </dd>
              </div>
              <div className="dcs-metric">
                <dt className="dcs-metric-label">Remaining</dt>
                <dd className="dcs-metric-value">{Math.max(0, allowance.maxAllowedHours - previewTotalHours)} hrs</dd>
              </div>
            </dl>

            {(!data.schedule.id || data.student.userId) && (
              <div className="dcs-nav-links">
                {!data.schedule.id && (
                  <button type="button" className="btn-primary btn-sm" disabled={!data.term || Boolean(busyAction)}
                    onClick={handleOpenDraft}>
                    {busyAction === 'open-draft' ? 'Opening…' : 'Create draft schedule'}
                  </button>
                )}
                {data.student.userId && (
                  <>
                    {editable && data.term ? (
                      <Link
                        to={`/auto-builder/${data.student.userId}?termId=${encodeURIComponent(data.term.id)}`}
                        state={{
                          back: {
                            to: `/draft-courses/${data.student.userId}?termId=${encodeURIComponent(data.term.id)}`,
                            label: '← Back to draft courses',
                          },
                        }}
                        className="btn-primary btn-sm"
                      >
                        Auto-build schedule
                      </Link>
                    ) : (
                      <button type="button" className="btn-primary btn-sm" disabled>
                        Auto-build schedule
                      </button>
                    )}
                    <Link to={`/slot-management/${data.student.userId}${data.term ? "?termId=" + data.term.id : ""}`} className="dcs-nav-link btn-sm">
                      Manage slots
                    </Link>
                    <Link to={`/schedule-validation/${data.student.userId}${data.term ? "?termId=" + data.term.id : ""}`} className="dcs-nav-link btn-sm">
                      Validate &amp; status
                    </Link>
                  </>
                )}
              </div>
            )}
          </section>
        )}
      </section>

      <SuccessToast message={notice} onDismiss={() => setNotice('')} />

      {!loading && data && (
        <div className="dcs-course-workspace">
          {data.bachelorPlanning && data.term && data.schedule.id && (
            <BachelorProjectPanel key={data.schedule.id} studentId={studentId} term={data.term}
              planning={data.bachelorPlanning} editable={editable && !busyAction} onUpdate={applyServerState} />
          )}
          <section className="dcs-panel" aria-labelledby="dcs-mandatory-title">
            <div className="dcs-panel-header">
              <div>
                <h2 id="dcs-mandatory-title">1. Mandatory Course Candidates ({mandatoryCandidates.length})</h2>
                <p className="dcs-panel-subtitle">
                  Select failed and unattended courses first. Approved removals are excluded.
                </p>
              </div>
              <div className="dcs-toolbar">
                <button
                  type="button"
                  className="btn-secondary btn-sm"
                  disabled={!editable || Boolean(busyAction) || mandatoryCandidates.length === 0}
                  onClick={() => setCheckedIds(mandatoryCandidates.map((c) => c.courseId))}
                >
                  Select all
                </button>
                <button
                  type="button"
                  className="btn-secondary btn-sm"
                  disabled={!editable || Boolean(busyAction) || checkedIds.length === 0}
                  onClick={() => setCheckedIds([])}
                >
                  Clear
                </button>
                <button
                  type="button"
                  className="btn-primary"
                  disabled={!editable || Boolean(busyAction) || previewExceedsLimit}
                  onClick={handleSaveMandatory}
                >
                  {busyAction === 'save-mandatory' ? 'Saving…' : 'Save mandatory courses'}
                </button>
              </div>
            </div>

            {previewExceedsLimit && (
              <div className="dcs-feedback dcs-feedback--error" role="alert">
                <span>
                  Selected hours ({previewTotalHours} hrs) exceed the student&apos;s maximum allowance of {allowance.maxAllowedHours} hrs.
                </span>
              </div>
            )}

            {mandatoryCandidates.length === 0 ? (
              <div className="dcs-empty-box">
                No pending mandatory-course candidates were found for this student.
              </div>
            ) : (
              <div className="dcs-course-list">
                {mandatoryCandidates.map((course) => {
                  const isChecked = checkedSet.has(course.courseId);
                  return (
                    <div
                      key={course.courseId}
                      className={`dcs-course-row${isChecked ? ' is-selected' : ''}`}
                    >
                      <label className="dcs-course-check">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          disabled={!editable || Boolean(busyAction)}
                          onChange={() => toggleMandatory(course.courseId)}
                        />
                        <div className="dcs-course-meta">
                          <span className="dcs-course-title">
                            {course.code} — {course.name}
                          </span>
                          <span className="dcs-course-sub">
                            {course.creditHours} credit hours
                            {!course.hasOffering && ' · No offering in active term'}
                          </span>
                        </div>
                      </label>
                      <div className="dcs-course-right">
                        {(course.mandatoryReasons || []).map((reason) => (
                          <Badge key={reason} variant={reason === 'failed' ? 'elective' : 'upcoming'}>
                            {reason === 'failed' ? 'Failed' : 'Unattended'}
                          </Badge>
                        ))}
                        {course.pendingRemoval && <Badge variant="upcoming">Removal pending</Badge>}
                        {course.selected && <Badge variant="active">Saved in draft</Badge>}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {!data.bachelorPlanning?.season && <section className="dcs-panel" aria-labelledby="dcs-nonmandatory-title">
            <div className="dcs-panel-header">
              <div>
                <h2 id="dcs-nonmandatory-title">2. Non-Mandatory Courses</h2>
                <p className="dcs-panel-subtitle">
                  Published offerings for this term that match the student’s academic progress.
                </p>
              </div>
            </div>

            {!allowance.canAddNonMandatory && allowance.blockReason && (
              <div className="dcs-feedback dcs-feedback--warning" role="status">
                <span>{allowance.blockReason}</span>
              </div>
            )}

            {availableNonMandatory.length === 0 ? (
              <div className="dcs-empty-box">
                No eligible non-mandatory courses are available for this term.
              </div>
            ) : (
              <div className="dcs-course-list">
                {availableNonMandatory.map((course) => (
                  <div
                    key={course.offeringId || course.courseId}
                    className={`dcs-course-row${course.selected ? ' is-selected' : ''}`}
                  >
                    <div className="dcs-course-meta">
                      <span className="dcs-course-title">
                        {course.code} — {course.name}
                      </span>
                      <span className="dcs-course-sub">
                        {course.creditHours} credit hours{course.courseType ? ` · ${course.courseType}` : ''}
                      </span>
                    </div>
                    <div className="dcs-course-right">
                      {course.selected ? (
                        <>
                          <Badge variant="active">In draft</Badge>
                          <button
                            type="button"
                            className="btn-danger btn-sm"
                            disabled={!editable || Boolean(busyAction)}
                            onClick={() => handleRemoveCourse(course.courseId, course.code)}
                          >
                            {busyAction === `remove-${course.courseId}` ? 'Removing…' : 'Remove'}
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          className="btn-primary btn-sm"
                          disabled={
                            !editable ||
                            Boolean(busyAction) ||
                            !allowance.canAddNonMandatory ||
                            !course.fitsInRemainingHours
                          }
                          onClick={() => handleAddNonMandatory(course)}
                        >
                          {busyAction === `add-${course.courseId}`
                            ? 'Adding…'
                            : !course.fitsInRemainingHours
                              ? 'Exceeds hours'
                              : 'Add course'}
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>}

          <section className="dcs-panel" aria-labelledby="dcs-summary-courses-title">
            <div className="dcs-panel-header">
              <div>
                <h2 id="dcs-summary-courses-title">Current Draft Courses ({selectedCourses.length})</h2>
                <p className="dcs-panel-subtitle">
                  Total saved credit hours: {allowance.totalSelectedHours} / {allowance.maxAllowedHours} hrs
                </p>
              </div>
              {editable && data.schedule.id && (
                <button type="button" className="btn-primary" disabled={Boolean(busyAction) || previewExceedsLimit}
                  onClick={handleSaveDraft}>
                  {busyAction === 'save-draft' ? 'Saving…' : 'Save draft'}
                </button>
              )}
            </div>

            {selectedCourses.length === 0 ? (
              <div className="dcs-empty-box">No courses are currently saved in this draft schedule.</div>
            ) : (
              <div className="dcs-course-list">
                {selectedCourses.map((course) => (
                  <div key={course.courseId} className="dcs-course-row is-selected">
                    <div className="dcs-course-meta">
                      <span className="dcs-course-title">
                        {course.code || course.courseId} {course.name ? `— ${course.name}` : ''}
                      </span>
                      <span className="dcs-course-sub">
                        {course.creditHours} credit hours · {course.assignedSlotsCount || 0} slot(s) assigned
                      </span>
                    </div>
                    <div className="dcs-course-right">
                      <Badge variant={course.isMandatory ? 'core' : 'elective'}>
                        {course.isMandatory ? 'Mandatory' : 'Non-Mandatory'}
                      </Badge>
                      {!course.isMandatory && (!data.bachelorPlanning?.season || course.courseId !== data.bachelorProject?.id) && <button
                        type="button"
                        className="btn-danger btn-sm"
                        disabled={!editable || Boolean(busyAction)}
                        onClick={() => handleRemoveCourse(course.courseId, course.code)}
                      >
                        {busyAction === `remove-${course.courseId}` ? 'Removing…' : 'Remove'}
                      </button>}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </section>
  );
}

