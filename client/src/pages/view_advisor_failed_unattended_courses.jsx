import { useState } from 'react';
import { getMandatoryCourseCandidates } from '../services/view_advisor_failed_unattended_courses_service';
import '../styles/view_advisor_failed_unattended_courses_styles.css';

const apiMessage = (error) =>
  error.response?.data?.message || 'Could not load mandatory-course candidates. Please try again.';

const formatPercent = (value) =>
  value === null || value === undefined ? 'Not available' : `${Number(value).toFixed(2)}%`;

function CandidateCard({ course }) {
  return (
    <article className="candidate-card">
      <div className="candidate-card-heading">
        <div>
          <p className="candidate-course-code">{course.code}</p>
          <h2>{course.name}</h2>
        </div>
        <span className="candidate-credit-hours">
          {course.creditHours} credit hours
        </span>
      </div>

      <div className="candidate-reasons" aria-label="Mandatory reasons">
        {course.mandatoryReasons.map((reason) => (
          <span className={`candidate-reason candidate-reason-${reason}`} key={reason}>
            {reason === 'failed' ? 'Failed' : 'Unattended'}
          </span>
        ))}
      </div>

      <div className="candidate-attempts">
        {course.records.map((record, index) => (
          <section
            className="candidate-attempt"
            key={`${record.term._id || record.term.academicYear}-${record.attemptType}-${index}`}
          >
            <div className="candidate-attempt-heading">
              <h3>
                {record.term.season} {record.term.academicYear}
              </h3>
              <span>{record.attemptType.replaceAll('-', ' ')}</span>
            </div>

            <div className="candidate-metrics">
              <div className="candidate-metric">
                <span>Attendance</span>
                <strong>{formatPercent(record.attendancePercentage)}</strong>
                {record.totalSessions > 0 && (
                  <small>
                    {record.attendedSessions} of {record.totalSessions} sessions
                  </small>
                )}
              </div>
              <div className="candidate-metric">
                <span>Grade</span>
                <strong>{formatPercent(record.gradePercentage)}</strong>
              </div>
            </div>
          </section>
        ))}
      </div>
    </article>
  );
}

export default function MandatoryCourseCandidates() {
  const [studentId, setStudentId] = useState('');
  const [result, setResult] = useState(null);
  const [errorMessage, setErrorMessage] = useState('');
  const [loading, setLoading] = useState(false);

  const onSubmit = async (event) => {
    event.preventDefault();
    const normalizedId = studentId.trim();
    if (!normalizedId) {
      setErrorMessage('Enter a student ID to search.');
      setResult(null);
      return;
    }

    setLoading(true);
    setErrorMessage('');
    setResult(null);
    try {
      const response = await getMandatoryCourseCandidates(normalizedId);
      setResult(response.data);
    } catch (error) {
      setErrorMessage(apiMessage(error));
    } finally {
      setLoading(false);
    }
  };

  const candidates = result?.mandatoryCourseCandidates || [];

  return (
    <section className="page mandatory-candidates-page">
      <p className="eyebrow">Advising workspace · Requirement 61</p>
      <h1>Mandatory-course candidates</h1>
      <p className="mandatory-candidates-intro">
        Review failed and unattended courses for an advising student. Courses with
        an approved mandatory-course removal are excluded.
      </p>

      <form className="candidate-search" onSubmit={onSubmit}>
        <label htmlFor="candidate-student-id">Student ID</label>
        <div className="candidate-search-controls">
          <input
            id="candidate-student-id"
            name="studentId"
            type="text"
            value={studentId}
            onChange={(event) => setStudentId(event.target.value)}
            placeholder="e.g. 64-12345"
            autoComplete="off"
            aria-describedby="candidate-student-id-help"
          />
          <button type="submit" className="btn-primary" disabled={loading}>
            {loading ? 'Searching…' : 'View candidates'}
          </button>
        </div>
        <small id="candidate-student-id-help">
          Enter the student ID or a student profile ID.
        </small>
      </form>

      {errorMessage && (
        <p className="candidate-feedback candidate-feedback-error" role="alert">
          {errorMessage}
        </p>
      )}

      {result && (
        <section className="candidate-results" aria-live="polite">
          <div className="candidate-results-heading">
            <div>
              <p className="eyebrow">Student record</p>
              <h2>{result.student.studentId}</h2>
            </div>
            <span className="candidate-count">
              {candidates.length} {candidates.length === 1 ? 'course' : 'courses'}
            </span>
          </div>

          {candidates.length ? (
            <div className="candidate-list">
              {candidates.map((course) => (
                <CandidateCard course={course} key={course._id} />
              ))}
            </div>
          ) : (
            <div className="candidate-empty">
              <h3>No mandatory-course candidates</h3>
              <p>
                No failed or unattended course records were found for this student,
                or all matching courses have approved removals.
              </p>
            </div>
          )}
        </section>
      )}
    </section>
  );
}
