import { useState } from 'react';
import { Link } from 'react-router-dom';
import RemovalRequestModal from '../components/advising/RemovalRequestModal';
import Badge from '../components/common/Badge';
import { ROLES } from '../constants/roles';
import { useAuth } from '../context/AuthContext';
import { getMandatoryCourseCandidates } from '../services/view_advisor_failed_unattended_courses_service';
import { getRemovalRequests } from '../services/mandatoryRemovalService';
import '../styles/view_advisor_failed_unattended_courses_styles.css';
import PageHero from '../components/common/PageHero';

const apiMessage = (error) =>
  error.response?.data?.message || 'Could not load mandatory-course candidates. Please try again.';

function CandidateCard({ course, pending, canRequest, onRequest }) {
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

      <div className="candidate-attempts">
        {course.records.map((record, index) => (
          <section
            className="candidate-attempt"
            key={`${record.term._id || record.term.academicYear}-${record.attemptType}-${index}`}
            aria-label={`${record.term.season} ${record.term.academicYear} course status`}
          >
            <span className="candidate-attempt-term">
              {record.term.season} {record.term.academicYear}
            </span>
            <span className="candidate-attempt-type">
              {record.attemptType.replaceAll('-', ' ')}
            </span>
            <div className="candidate-reasons" aria-label="Course status">
              {record.mandatoryReasons.map((reason) => (
                <span className={`candidate-reason candidate-reason-${reason}`} key={reason}>
                  {reason === 'failed' ? 'Failed' : 'Unattended'}
                </span>
              ))}
            </div>
          </section>
        ))}
      </div>

      {(pending || canRequest) && (
        <div className="candidate-removal">
          {pending ? (
            <Badge variant="upcoming">Removal request pending</Badge>
          ) : (
            <button type="button" className="btn-secondary btn-sm" onClick={() => onRequest(course)}>
              Request removal
            </button>
          )}
        </div>
      )}
    </article>
  );
}

export default function MandatoryCourseCandidates() {
  const [studentId, setStudentId] = useState('');
  const [result, setResult] = useState(null);
  const [errorMessage, setErrorMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const { user } = useAuth();
  const isAdvisor = user?.role === ROLES.ADVISOR;
  const [pendingCourseIds, setPendingCourseIds] = useState(new Set());
  const [requestCourse, setRequestCourse] = useState(null);
  const [requestNotice, setRequestNotice] = useState('');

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
      setRequestNotice('');
      // Req 64: courses that already have a pending removal request (advisors only)
      if (isAdvisor) {
        const requests = await getRemovalRequests(response.data.student.id).catch(() => null);
        setPendingCourseIds(
          new Set((requests?.data.requests || []).filter((item) => item.status === 'Pending').map((item) => item.courseId)),
        );
      }
    } catch (error) {
      setErrorMessage(apiMessage(error));
    } finally {
      setLoading(false);
    }
  };

  const candidates = result?.mandatoryCourseCandidates || [];

  return (
    <section className="page mandatory-candidates-page">
      <PageHero
        eyebrow="Advising workspace · Mandatory Candidates"
        title="Mandatory-course candidates"
        subtitle="Review failed and unattended courses for an advising student. Courses with an approved mandatory-course removal are excluded."
      />

      <form className="candidate-search" onSubmit={onSubmit}>
        <label htmlFor="candidate-student-id">Student ID</label>
        <div className="candidate-search-controls">
          <input
            id="candidate-student-id"
            name="studentId"
            type="text"
            value={studentId}
            onChange={(event) => setStudentId(event.target.value)}
            placeholder="Enter GUC student ID, e.g. 64-12345"
            autoComplete="off"
            aria-describedby="candidate-student-id-help"
          />
          <button type="submit" className="btn-primary" disabled={loading}>
            {loading ? 'Searching…' : 'View candidates'}
          </button>
        </div>
        <small id="candidate-student-id-help">
          Enter the GUC student ID shown in the student record.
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
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
              <span className="candidate-count">
                {candidates.length} {candidates.length === 1 ? 'course' : 'courses'}
              </span>
              <Link
                to={`/draft-courses/${encodeURIComponent(result.student.studentId)}`}
                className="btn-secondary btn-sm"
              >
                Select courses for draft
              </Link>
            </div>
          </div>

          {requestNotice && (
            <p className="candidate-feedback candidate-feedback-success" role="status">
              {requestNotice}
            </p>
          )}

          {candidates.length ? (
            <div className="candidate-list">
              {candidates.map((course) => (
                <CandidateCard
                  course={course}
                  key={course._id}
                  pending={pendingCourseIds.has(String(course._id))}
                  canRequest={isAdvisor}
                  onRequest={(selected) => {
                    setRequestNotice('');
                    setRequestCourse(selected);
                  }}
                />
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

      {requestCourse && result && (
        <RemovalRequestModal
          studentId={result.student.id}
          course={requestCourse}
          onClose={() => setRequestCourse(null)}
          onSubmitted={(request) => {
            setPendingCourseIds((current) => new Set(current).add(String(request.courseId)));
            setRequestNotice(`Removal request for ${requestCourse.code} submitted. It is now pending.`);
            setRequestCourse(null);
          }}
        />
      )}
    </section>
  );
}
