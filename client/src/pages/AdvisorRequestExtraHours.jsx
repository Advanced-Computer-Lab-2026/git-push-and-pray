import React, { useState, useEffect, useMemo } from 'react';
import { useParams, useLocation, Link } from 'react-router-dom';
import {
  getStudentExtraHoursEligibility,
  submitExtraHoursRequest,
} from '../services/extraHoursRequestService';
import './AdvisorRequestExtraHours.css';

const REPEATED_COURSE_RATE = 1000;
const NEW_COURSE_RATE = 800;
const HARD_CAP_HOURS = 34;
const MAX_NON_GRADUATING_HOURS = 3;

export default function AdvisorRequestExtraHours() {
  const { studentId: paramStudentId } = useParams();
  const location = useLocation();

  const [activeStudentId, setActiveStudentId] = useState(paramStudentId || '');
  const [lookupInput, setLookupInput] = useState(paramStudentId || '');
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [submitSuccess, setSubmitSuccess] = useState(null);

  const [studentData, setStudentData] = useState(null);
  const [isGraduating, setIsGraduating] = useState(false);
  const [advisorNote, setAdvisorNote] = useState('');
  const [courses, setCourses] = useState([
    {
      id: 'row-1',
      courseCode: '',
      courseTitle: '',
      creditHours: 3,
      isRepeated: false,
    },
  ]);

  // Reversible navigation back target
  const backTarget = location.state?.back?.to || (
    activeStudentId ? `/advisor/students/${encodeURIComponent(activeStudentId)}` : '/advisor/students'
  );
  const backLabel = location.state?.back?.label || (
    activeStudentId ? 'Back to student details' : 'Back to students'
  );

  const fetchEligibility = async (idToFetch) => {
    if (!idToFetch || !idToFetch.trim()) return;
    setLoading(true);
    setError(null);
    setSubmitSuccess(null);
    try {
      const data = await getStudentExtraHoursEligibility(idToFetch.trim());
      setStudentData(data);
      setIsGraduating(Boolean(data.eligibility?.isGraduatingWithinOneYear));
      setActiveStudentId(idToFetch.trim());

      // If candidates exist and initial course row is empty, prefill
      if (Array.isArray(data.candidateCourses) && data.candidateCourses.length > 0) {
        setCourses([
          {
            id: 'row-candidate-0',
            courseCode: data.candidateCourses[0].courseCode || '',
            courseTitle: data.candidateCourses[0].courseTitle || '',
            creditHours: data.candidateCourses[0].creditHours || 3,
            isRepeated: Boolean(data.candidateCourses[0].isRepeated ?? true),
          },
        ]);
      }
    } catch (err) {
      setError(
        err.response?.data?.message ||
          err.message ||
          'Failed to retrieve student extra-hours eligibility.',
      );
      setStudentData(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (paramStudentId) {
      setActiveStudentId(paramStudentId);
      setLookupInput(paramStudentId);
      fetchEligibility(paramStudentId);
    }
  }, [paramStudentId]);

  const handleLookupSubmit = (e) => {
    e.preventDefault();
    if (!lookupInput.trim()) return;
    fetchEligibility(lookupInput.trim());
  };

  // Eligibility and allowance calculations
  const standardAllowance = studentData?.eligibility?.standardAllowance ?? 24;
  const isProbation = useMemo(() => {
    if (!studentData) return false;
    const standing = String(studentData.student?.academicStanding || '').toLowerCase();
    const gpa = Number(studentData.student?.gpa);
    return Boolean(studentData.eligibility?.isProbation) || standing.includes('probation') || gpa >= 3.70;
  }, [studentData]);

  const repeatedRate = studentData?.pricing?.repeatedPricePerHour ?? REPEATED_COURSE_RATE;
  const newRate = studentData?.pricing?.newPricePerHour ?? NEW_COURSE_RATE;

  // Maximum allowed extra hours based on graduation status
  const maxAllowedExtraHours = useMemo(() => {
    const headroom = Math.max(0, HARD_CAP_HOURS - standardAllowance);
    if (isGraduating) {
      return headroom;
    }
    return Math.min(MAX_NON_GRADUATING_HOURS, headroom);
  }, [standardAllowance, isGraduating]);

  // Live itemized calculations
  const courseCalculations = useMemo(() => {
    return courses.map((c) => {
      const hours = Number(c.creditHours) || 0;
      const rate = c.isRepeated ? repeatedRate : newRate;
      const subtotal = hours * rate;
      return { ...c, hours, rate, subtotal };
    });
  }, [courses, repeatedRate, newRate]);

  const totalRequestedHours = useMemo(() => {
    return courseCalculations.reduce((sum, c) => sum + c.hours, 0);
  }, [courseCalculations]);

  const resultingTotalHours = standardAllowance + totalRequestedHours;
  const totalCost = useMemo(() => {
    return courseCalculations.reduce((sum, c) => sum + c.subtotal, 0);
  }, [courseCalculations]);

  // Validation rules
  const validationError = useMemo(() => {
    if (!studentData) return null;
    if (isProbation) {
      return 'Academic Probation: Students on academic probation cannot receive extra credit hours under any circumstance.';
    }
    if (totalRequestedHours <= 0) {
      return 'Please specify at least 1 credit hour across the requested courses.';
    }
    if (resultingTotalHours > HARD_CAP_HOURS) {
      return `Total credit hours (${resultingTotalHours} hrs) exceeds the absolute university hard cap of ${HARD_CAP_HOURS} hours.`;
    }
    if (totalRequestedHours > maxAllowedExtraHours) {
      if (isGraduating) {
        return `Requested extra hours (${totalRequestedHours} hrs) exceeds maximum allowable hours (${maxAllowedExtraHours} hrs) to stay within ${HARD_CAP_HOURS} total hours.`;
      }
      return `Non-graduating students may request at most ${MAX_NON_GRADUATING_HOURS} extra credit hours (requested: ${totalRequestedHours} hrs).`;
    }
    const hasEmptyCode = courses.some((c) => !c.courseCode || !c.courseCode.trim());
    if (hasEmptyCode) {
      return 'All requested course rows must have a valid Course Code.';
    }
    return null;
  }, [studentData, isProbation, totalRequestedHours, resultingTotalHours, maxAllowedExtraHours, isGraduating, courses]);

  // Course row operations
  const handleCourseChange = (id, field, value) => {
    setCourses((prev) =>
      prev.map((item) => (item.id === id ? { ...item, [field]: value } : item)),
    );
  };

  const handleAddCourseRow = () => {
    setCourses((prev) => [
      ...prev,
      {
        id: `row-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        courseCode: '',
        courseTitle: '',
        creditHours: 3,
        isRepeated: false,
      },
    ]);
  };

  const handleRemoveCourseRow = (id) => {
    if (courses.length <= 1) return;
    setCourses((prev) => prev.filter((item) => item.id !== id));
  };

  const handleAddCandidateCourse = (candidate) => {
    const existingIndex = courses.findIndex(
      (c) => c.courseCode.trim().toUpperCase() === candidate.courseCode.trim().toUpperCase(),
    );
    if (existingIndex >= 0) return;

    // Check if the only row is empty; if so, replace it
    if (courses.length === 1 && !courses[0].courseCode.trim()) {
      setCourses([
        {
          id: courses[0].id,
          courseCode: candidate.courseCode,
          courseTitle: candidate.courseTitle || '',
          creditHours: candidate.creditHours || 3,
          isRepeated: Boolean(candidate.isRepeated ?? true),
        },
      ]);
    } else {
      setCourses((prev) => [
        ...prev,
        {
          id: `row-${Date.now()}`,
          courseCode: candidate.courseCode,
          courseTitle: candidate.courseTitle || '',
          creditHours: candidate.creditHours || 3,
          isRepeated: Boolean(candidate.isRepeated ?? true),
        },
      ]);
    }
  };

  // Submit request
  const handleSubmit = async (e) => {
    e.preventDefault();
    if (validationError) return;
    if (!activeStudentId) return;

    setSubmitting(true);
    setError(null);
    try {
      const payload = {
        courses: courses.map((c) => ({
          courseCode: c.courseCode.trim(),
          courseTitle: (c.courseTitle || c.courseCode).trim(),
          creditHours: Number(c.creditHours),
          isRepeated: Boolean(c.isRepeated),
        })),
        isGraduatingWithinOneYear: isGraduating,
        advisorNote: advisorNote.trim(),
      };

      const result = await submitExtraHoursRequest(activeStudentId, payload);
      setSubmitSuccess(result);
    } catch (err) {
      setError(
        err.response?.data?.message ||
          err.message ||
          'Failed to submit extra-hours request.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="areh-page">
      <nav className="areh-nav" aria-label="Breadcrumb">
        <Link to={backTarget} className="areh-back-link">
          ← {backLabel}
        </Link>
      </nav>

      <header className="areh-header">
        <h1>Request Extra Credit Hours</h1>
        <p>
          Requirement 83: Request extra credit hours for an advising student with itemized course pricing and allowance validation.
        </p>
      </header>

      {/* Student Lookup if no student selected or to switch student */}
      {!paramStudentId && (
        <div className="areh-lookup-card">
          <form onSubmit={handleLookupSubmit} className="areh-lookup-form">
            <div className="areh-form-group">
              <label htmlFor="studentLookupInput">Advising Student ID or GUC ID</label>
              <input
                id="studentLookupInput"
                type="text"
                className="areh-input"
                placeholder="e.g. 49-10010 or 64f0..."
                value={lookupInput}
                onChange={(e) => setLookupInput(e.target.value)}
                disabled={loading || submitting}
              />
            </div>
            <button
              type="submit"
              className="btn-primary"
              disabled={loading || !lookupInput.trim()}
            >
              {loading ? 'Checking...' : 'Check Eligibility'}
            </button>
          </form>
        </div>
      )}

      {loading && (
        <div className="areh-alert areh-alert--info">
          Loading student eligibility and allowance information...
        </div>
      )}

      {error && (
        <div className="areh-alert areh-alert--danger" role="alert">
          <strong>Request Error:</strong> {error}
        </div>
      )}

      {submitSuccess && (
        <div className="areh-alert areh-alert--success" role="status">
          <h3 style={{ margin: '0 0 0.5rem', fontSize: '1.15rem' }}>
            Extra-Hours Request Submitted Successfully!
          </h3>
          <p style={{ margin: '0 0 0.75rem' }}>
            The request for <strong>{submitSuccess.totalRequestedHours || submitSuccess.totalHours} extra credit hours</strong> (Total: EGP {(submitSuccess.totalCost || 0).toLocaleString()}) has been sent for Coordinator review.
          </p>
          <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
            <Link to="/extra-hours/history" className="btn-primary" style={{ textDecoration: 'none' }}>
              View in Status History
            </Link>
            <Link to={backTarget} className="btn-secondary" style={{ textDecoration: 'none' }}>
              Return to Student Details
            </Link>
          </div>
        </div>
      )}

      {studentData && !submitSuccess && (
        <form onSubmit={handleSubmit}>
          {/* Student Overview Card */}
          <div className="areh-student-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '0.5rem' }}>
              <div>
                <h2 style={{ margin: '0 0 0.25rem', fontSize: '1.3rem' }}>
                  {studentData.student?.fullName || 'Advising Student'}
                </h2>
                <div style={{ color: '#4b5563', fontSize: '0.9rem' }}>
                  ID: <strong>{studentData.student?.studentId}</strong> | Major: <strong>{studentData.student?.major || 'N/A'}</strong> | Semester: <strong>{studentData.student?.currentSemester ?? 'N/A'}</strong>
                </div>
              </div>
              <div>
                <span className={`areh-badge ${isProbation ? 'areh-badge--probation' : 'areh-badge--good'}`}>
                  {isProbation ? 'Academic Probation' : (studentData.student?.academicStanding || 'Good Standing')}
                </span>
              </div>
            </div>

            <div className="areh-student-grid">
              <div>
                <div className="areh-metric-label">GPA (GUC Scale)</div>
                <div className="areh-metric-value">{studentData.student?.gpa ?? 'N/A'}</div>
              </div>
              <div>
                <div className="areh-metric-label">Standard Allowance</div>
                <div className="areh-metric-value">{standardAllowance} hrs</div>
              </div>
              <div>
                <div className="areh-metric-label">Max Allowed Extra</div>
                <div className="areh-metric-value" style={{ color: isProbation ? '#dc2626' : '#15803d' }}>
                  {isProbation ? '0 hrs (Blocked)' : `+${maxAllowedExtraHours} hrs`}
                </div>
              </div>
              <div>
                <div className="areh-metric-label">University Hard Cap</div>
                <div className="areh-metric-value">{HARD_CAP_HOURS} hrs</div>
              </div>
            </div>

            {/* Probation Alert */}
            {isProbation && (
              <div className="areh-alert areh-alert--danger" style={{ marginTop: '1.25rem', marginBottom: 0 }}>
                <strong>Academic Probation Restriction:</strong>
                <p style={{ margin: '0.25rem 0 0' }}>
                  Students with academic standing on Probation (or GPA &ge; 3.70 on the German scale) cannot receive extra credit hours under any circumstance. Submitting extra hours is disabled.
                </p>
              </div>
            )}

            {/* Graduation Status Toggle */}
            {!isProbation && (
              <div className="areh-grad-toggle-card">
                <div>
                  <label className="areh-checkbox-label" htmlFor="graduatingCheckbox">
                    <input
                      id="graduatingCheckbox"
                      type="checkbox"
                      checked={isGraduating}
                      onChange={(e) => setIsGraduating(e.target.checked)}
                      disabled={submitting}
                    />
                    Student is graduating within one academic year (final year)
                  </label>
                  <div className="areh-grad-hint">
                    {isGraduating
                      ? `Graduating students may request extra hours up to the 34-hour maximum cap (allowance: ${standardAllowance} hrs + up to ${maxAllowedExtraHours} extra hrs).`
                      : `Non-graduating students are limited to a maximum of ${MAX_NON_GRADUATING_HOURS} extra credit hours above their standard allowance.`}
                  </div>
                </div>
                <span className="areh-badge areh-badge--good">
                  Limit: +{maxAllowedExtraHours} hrs
                </span>
              </div>
            )}
          </div>

          {/* Candidate Courses Suggestion (e.g. Failed or Unattended courses) */}
          {!isProbation && Array.isArray(studentData.candidateCourses) && studentData.candidateCourses.length > 0 && (
            <div className="areh-candidate-courses">
              <div className="areh-candidate-title">
                Mandatory / Candidate Courses for this Student (Click to add):
              </div>
              <div className="areh-candidate-chips">
                {studentData.candidateCourses.map((candidate, idx) => (
                  <button
                    key={`${candidate.courseCode}-${idx}`}
                    type="button"
                    className="areh-chip-button"
                    onClick={() => handleAddCandidateCourse(candidate)}
                    title={`Add ${candidate.courseCode} (${candidate.creditHours} hrs, repeated: ${Boolean(candidate.isRepeated)})`}
                  >
                    + {candidate.courseCode} ({candidate.creditHours || 3} hrs{candidate.isRepeated ? ' • Repeated' : ''})
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Requested Courses Section */}
          {!isProbation && (
            <div className="areh-courses-section">
              <div className="areh-section-header">
                <h2>Specified Courses &amp; Credit Hours</h2>
                <div className="areh-pricing-notice">
                  Repeated: <strong>EGP {repeatedRate.toLocaleString()} / hr</strong> | New: <strong>EGP {newRate.toLocaleString()} / hr</strong>
                </div>
              </div>

              <table className="areh-courses-table">
                <thead>
                  <tr>
                    <th style={{ width: '22%' }}>Course Code</th>
                    <th style={{ width: '28%' }}>Course Title</th>
                    <th style={{ width: '14%' }}>Credit Hours</th>
                    <th style={{ width: '22%' }}>Type</th>
                    <th style={{ width: '14%' }}>Subtotal</th>
                    <th style={{ width: '50px' }}></th>
                  </tr>
                </thead>
                <tbody>
                  {courseCalculations.map((item) => (
                    <tr key={item.id}>
                      <td>
                        <input
                          type="text"
                          className="areh-input"
                          placeholder="e.g. CSEN 701"
                          value={item.courseCode}
                          onChange={(e) => handleCourseChange(item.id, 'courseCode', e.target.value.toUpperCase())}
                          required
                          disabled={submitting}
                          style={{ width: '100%' }}
                        />
                      </td>
                      <td>
                        <input
                          type="text"
                          className="areh-input"
                          placeholder="e.g. Computer Graphics"
                          value={item.courseTitle}
                          onChange={(e) => handleCourseChange(item.id, 'courseTitle', e.target.value)}
                          disabled={submitting}
                          style={{ width: '100%' }}
                        />
                      </td>
                      <td>
                        <select
                          className="areh-select"
                          value={item.creditHours}
                          onChange={(e) => handleCourseChange(item.id, 'creditHours', Number(e.target.value))}
                          disabled={submitting}
                          style={{ width: '100%' }}
                        >
                          {[1, 2, 3, 4, 5, 6, 7, 8].map((h) => (
                            <option key={h} value={h}>
                              {h} {h === 1 ? 'hr' : 'hrs'}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td>
                        <div className="areh-type-radios">
                          <label className="areh-type-radio-label">
                            <input
                              type="radio"
                              name={`type-${item.id}`}
                              checked={item.isRepeated}
                              onChange={() => handleCourseChange(item.id, 'isRepeated', true)}
                              disabled={submitting}
                            />
                            Repeated
                          </label>
                          <label className="areh-type-radio-label">
                            <input
                              type="radio"
                              name={`type-${item.id}`}
                              checked={!item.isRepeated}
                              onChange={() => handleCourseChange(item.id, 'isRepeated', false)}
                              disabled={submitting}
                            />
                            New
                          </label>
                        </div>
                        <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: '2px' }}>
                          @ EGP {item.rate.toLocaleString()}/hr
                        </div>
                      </td>
                      <td>
                        <strong style={{ color: '#111827' }}>
                          EGP {item.subtotal.toLocaleString()}
                        </strong>
                      </td>
                      <td>
                        {courses.length > 1 && (
                          <button
                            type="button"
                            className="areh-remove-btn"
                            onClick={() => handleRemoveCourseRow(item.id)}
                            title="Remove course row"
                            disabled={submitting}
                          >
                            ✕
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <button
                type="button"
                className="areh-add-btn"
                onClick={handleAddCourseRow}
                disabled={submitting}
              >
                + Add Another Course
              </button>
            </div>
          )}

          {/* Cost & Hours Summary Card */}
          {!isProbation && (
            <div className="areh-summary-card">
              <h3 style={{ margin: '0 0 1rem', fontSize: '1.15rem' }}>
                Credit Hours &amp; Itemized Cost Summary
              </h3>

              <div className="areh-summary-row">
                <span>Standard Credit-Hour Allowance:</span>
                <strong>{standardAllowance} hrs</strong>
              </div>

              <div className="areh-summary-row">
                <span>Requested Extra Hours:</span>
                <div>
                  <strong style={{ marginRight: '0.5rem' }}>{totalRequestedHours} hrs</strong>
                  <span
                    className={`areh-summary-badge ${
                      totalRequestedHours > maxAllowedExtraHours
                        ? 'areh-summary-badge--warn'
                        : 'areh-summary-badge--ok'
                    }`}
                  >
                    Max allowed: +{maxAllowedExtraHours} hrs
                  </span>
                </div>
              </div>

              <div className="areh-summary-row">
                <span>Resulting Total Scheduled Hours:</span>
                <div>
                  <strong style={{ marginRight: '0.5rem' }}>
                    {resultingTotalHours} / {HARD_CAP_HOURS} hrs
                  </strong>
                  <span
                    className={`areh-summary-badge ${
                      resultingTotalHours > HARD_CAP_HOURS
                        ? 'areh-summary-badge--warn'
                        : 'areh-summary-badge--ok'
                    }`}
                  >
                    Hard Cap: {HARD_CAP_HOURS} hrs
                  </span>
                </div>
              </div>

              <div className="areh-summary-row areh-summary-row--highlight">
                <span>Total Itemized Cost:</span>
                <span style={{ color: '#0066cc' }}>
                  EGP {totalCost.toLocaleString()}
                </span>
              </div>
            </div>
          )}

          {/* Validation Error Message */}
          {validationError && (
            <div className="areh-alert areh-alert--danger" role="alert">
              <strong>Validation:</strong> {validationError}
            </div>
          )}

          {/* Advisor Note */}
          {!isProbation && (
            <div className="areh-student-card" style={{ marginTop: '1.5rem' }}>
              <div className="areh-form-group">
                <label htmlFor="advisorNoteInput">
                  Advisor Justification Note (optional)
                </label>
                <textarea
                  id="advisorNoteInput"
                  className="areh-textarea"
                  rows="3"
                  placeholder="Explain academic rationale or circumstance for extra hours..."
                  value={advisorNote}
                  onChange={(e) => setAdvisorNote(e.target.value)}
                  disabled={submitting}
                />
              </div>
            </div>
          )}

          {/* Actions */}
          <div className="areh-actions">
            <Link to={backTarget} className="btn-secondary">
              Cancel
            </Link>
            <button
              type="submit"
              className="btn-primary"
              disabled={isProbation || Boolean(validationError) || submitting || loading}
            >
              {submitting ? 'Submitting Request...' : 'Submit Extra-Hours Request'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
