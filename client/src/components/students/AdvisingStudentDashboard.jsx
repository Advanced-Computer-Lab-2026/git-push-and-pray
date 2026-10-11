import { useEffect, useState, useCallback } from 'react';
import { getStudentProfile } from '../../services/studentService';
import './advisingStudentDashboard.css';

export default function AdvisingStudentDashboard({ student: initialStudent = null, initialLoading = false }) {
  const [student, setStudent] = useState(initialStudent);
  const [loading, setLoading] = useState(initialLoading || !initialStudent);
  const [error, setError] = useState('');

  const loadProfile = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await getStudentProfile();
      if (response?.data) {
        setStudent(response.data);
      } else {
        setError('Unable to load student profile.');
      }
    } catch {
      setError('Unable to load student profile.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!initialStudent) {
      loadProfile();
    }
  }, [initialStudent, loadProfile]);

  if (loading) {
    return (
      <section className="advising-dashboard">
        <p className="dashboard-message" role="status">
          Loading student dashboard…
        </p>
      </section>
    );
  }

  if (error && !student) {
    return (
      <section className="advising-dashboard">
        <div className="dashboard-error-card" role="alert">
          <p>{error}</p>
          <button type="button" className="retry-btn" onClick={loadProfile}>
            Retry
          </button>
        </div>
      </section>
    );
  }

  const currentStudent = student || {};
  const advisor = currentStudent.assignedAdvisor || currentStudent.advisor;
  const advisorName = advisor ? (advisor.name || advisor.fullName || (typeof advisor === 'string' ? advisor : null)) : null;
  const advisorEmail = advisor ? (advisor.email || currentStudent.advisorEmail || null) : null;
  const hasAdvisor = Boolean(advisorName);

  return (
    <section className="advising-dashboard">
      <header className="dashboard-header-card">
        <div className="dashboard-title-group">
          <h1>Student Dashboard</h1>
          <p className="dashboard-subtitle">
            {currentStudent.fullName || currentStudent.name || 'Advising Student'} &bull; {currentStudent.email || 'student@guc.edu.eg'}
          </p>
        </div>
        <span className="student-track-badge">
          {currentStudent.studentType || 'Advising Student'}
        </span>
      </header>

      {/* Requirement 15: Assigned Advisor Section */}
      <section className="assigned-advisor-section" aria-label="Assigned Advisor">
        <h2 className="section-heading">Assigned Academic Advisor</h2>
        {hasAdvisor ? (
          <div className="advisor-card-assigned">
            <p className="advisor-text-display">
              Assigned Advisor: {advisorName} ({advisorEmail || 'N/A'})
            </p>
            {advisorEmail && (
              <a
                href={`mailto:${advisorEmail}`}
                className="advisor-email-link"
                aria-label={`Email advisor ${advisorName}`}
              >
                <span>✉️</span>
                <span>Contact Advisor</span>
              </a>
            )}
          </div>
        ) : (
          <div className="advisor-card-empty">
            <p className="advisor-empty-text">No advisor assigned yet</p>
          </div>
        )}
      </section>

      {/* Academic Details Card */}
      <section className="academic-details-card" aria-label="Academic Details">
        <h2 className="section-heading">Academic Record</h2>
        <div className="academic-grid">
          <div className="academic-item">
            <span className="academic-label">Student ID</span>
            <span className="academic-value">{currentStudent.studentId || '—'}</span>
          </div>
          <div className="academic-item">
            <span className="academic-label">Major</span>
            <span className="academic-value">{currentStudent.major || '—'}</span>
          </div>
          <div className="academic-item">
            <span className="academic-label">Current Semester</span>
            <span className="academic-value">
              {currentStudent.currentSemester ? `Semester ${currentStudent.currentSemester}` : '—'}
            </span>
          </div>
          <div className="academic-item">
            <span className="academic-label">Academic Standing</span>
            <span className="academic-value">
              {currentStudent.academicStanding ? (
                <span
                  className={`standing-badge ${
                    String(currentStudent.academicStanding).toLowerCase().includes('good')
                      ? 'standing-good'
                      : 'standing-probation'
                  }`}
                >
                  {currentStudent.academicStanding}
                </span>
              ) : (
                '—'
              )}
            </span>
          </div>
          <div className="academic-item">
            <span className="academic-label">Workflow Status</span>
            <span className="academic-value">{currentStudent.workflowStatus || 'Draft'}</span>
          </div>
          <div className="academic-item">
            <span className="academic-label">Account Status</span>
            <span className="academic-value">{currentStudent.accountStatus || 'active'}</span>
          </div>
        </div>
      </section>
    </section>
  );
}
