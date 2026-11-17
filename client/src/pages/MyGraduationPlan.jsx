import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getMyAcceptedGraduationPlan } from '../services/graduationPlanService';
import './MyGraduationPlan.css';

const dateFormatter = new Intl.DateTimeFormat('en-GB', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
});

const formatDate = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : dateFormatter.format(date);
};

const apiErrorMessage = (error) =>
  error?.response?.data?.message || error?.message || 'We could not load your accepted graduation plan.';

export default function MyGraduationPlan() {
  const [plan, setPlan] = useState(null);
  const [loading, setLoading] = useState(true);
  const [notAccepted, setNotAccepted] = useState(false);
  const [error, setError] = useState('');

  const loadPlan = useCallback(async () => {
    setLoading(true);
    setError('');
    setNotAccepted(false);
    try {
      const acceptedPlan = await getMyAcceptedGraduationPlan();
      if (!acceptedPlan || acceptedPlan.status !== 'Accepted' || !Array.isArray(acceptedPlan.remainingCourses)) {
        throw new Error('The server returned an invalid accepted graduation plan.');
      }
      setPlan(acceptedPlan);
    } catch (loadError) {
      if (loadError?.response?.status === 404) {
        setPlan(null);
        setNotAccepted(true);
      } else {
        setError(apiErrorMessage(loadError));
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPlan();
  }, [loadPlan]);

  return (
    <section className="mgp-page">
      <header className="page-header-container">
        <div className="page-title-group">
          <p className="eyebrow">Advising Student · Requirement 114</p>
          <h1>My Graduation Plan</h1>
          <p className="page-subtitle">
            View the graduation plan accepted by your Coordinator and its planned course placements.
          </p>
        </div>
        {!loading && plan && (
          <button type="button" className="btn-secondary btn-sm" onClick={loadPlan}>
            Refresh
          </button>
        )}
      </header>

      {loading ? (
        <p className="mgp-state" role="status">Loading your accepted graduation plan…</p>
      ) : error ? (
        <div className="mgp-state mgp-state--error" role="alert">
          <p>{error}</p>
          <button type="button" className="btn-secondary btn-sm" onClick={loadPlan}>
            Retry
          </button>
        </div>
      ) : notAccepted ? (
        <div className="mgp-state mgp-state--empty">
          <h2>No accepted graduation plan yet</h2>
          <p>
            Your plan will appear here after your Coordinator accepts it. Draft or submitted plans are not visible on
            this page.
          </p>
        </div>
      ) : plan ? (
        <article className="mgp-plan">
          <header className="mgp-plan__header">
            <div>
              <p className="mgp-eyebrow">Coordinator decision</p>
              <h2>Accepted Graduation Plan</h2>
            </div>
            <span className="mgp-status">Accepted</span>
          </header>

          <dl className="mgp-meta">
            <div>
              <dt>Submitted</dt>
              <dd>{formatDate(plan.submittedAt)}</dd>
            </div>
            <div>
              <dt>Accepted</dt>
              <dd>{formatDate(plan.acceptedAt)}</dd>
            </div>
            {plan.advisor?.fullName && (
              <div>
                <dt>Creating Advisor</dt>
                <dd>{plan.advisor.fullName}</dd>
              </div>
            )}
            {plan.totalRemainingCreditHours !== null && plan.totalRemainingCreditHours !== undefined && (
              <div>
                <dt>Remaining credit hours</dt>
                <dd>{plan.totalRemainingCreditHours}</dd>
              </div>
            )}
          </dl>

          {plan.responseNote && (
            <p className="mgp-note">
              <strong>Coordinator note:</strong> {plan.responseNote}
            </p>
          )}

          <div className="mgp-courses">
            <h3>Remaining courses</h3>
            {plan.remainingCourses.length === 0 ? (
              <p className="mgp-courses__empty">No remaining course details are recorded in this plan.</p>
            ) : (
              <div className="mgp-table-wrap">
                <table className="mgp-table">
                  <thead>
                    <tr>
                      <th scope="col">Course</th>
                      <th scope="col">Credit hours</th>
                      <th scope="col">Planned term</th>
                      <th scope="col">Fulfillment</th>
                    </tr>
                  </thead>
                  <tbody>
                    {plan.remainingCourses.map((course, index) => (
                      <tr key={`${course.courseCode || 'course'}-${index}`}>
                        <td>
                          <span className="mgp-course-code">{course.courseCode || '—'}</span>
                          <span className="mgp-course-name">{course.courseName || ''}</span>
                          {Array.isArray(course.prerequisites) && course.prerequisites.length > 0 && (
                            <span className="mgp-course-prerequisites">
                              Prerequisites: {course.prerequisites.join(', ')}
                            </span>
                          )}
                        </td>
                        <td>{course.creditHours ?? '—'}</td>
                        <td>
                          {course.assignedTerm ||
                            (course.offeringSeason ? `${course.offeringSeason} (term not specified)` : '—')}
                        </td>
                        <td>{course.fulfillmentType === 'exit_exam' ? 'Exit exam' : 'Course'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </article>
      ) : (
        <div className="mgp-state mgp-state--error" role="alert">
          <p>Your accepted graduation plan could not be displayed.</p>
          <button type="button" className="btn-secondary btn-sm" onClick={loadPlan}>
            Retry
          </button>
        </div>
      )}

      <Link to="/dashboard" className="mgp-back-link">
        ← Back to Dashboard
      </Link>
    </section>
  );
}
