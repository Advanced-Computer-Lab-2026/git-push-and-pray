import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { userService } from '../services/userService';
import { useAuth } from '../context/AuthContext';
import CalendarIntegrationPanel from '../components/calendar/CalendarIntegrationPanel';
import LoadingState from '../components/common/LoadingState';
import './ProfilePage.css';

/**
 * View Profile Information Page
 * 
 * Consolidated single LinkedIn-style card layout:
 * - Cover banner with academic theme and GUC insignia
 * - Overlapping circular avatar with user initials
 * - Full name, headline, location, email, and status badges
 * - Quick action pills (Weekly Schedule, Mails, Courses, Advising)
 * - Academic record and advising information grid in a single card
 */
export default function ProfilePage() {
  const { user: authUser } = useAuth();
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchProfile = async () => {
    setLoading(true);
    setError('');
    try {
      const response = await userService.getMyProfile();
      if (response.success && response.data) {
        setProfile(response.data);
      } else {
        setError('Failed to load profile data.');
      }
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Error fetching profile.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchProfile();
  }, []);

  const getInitials = (name) => {
    if (!name) return 'U';
    return name
      .split(' ')
      .map((part) => part[0])
      .slice(0, 2)
      .join('')
      .toUpperCase();
  };

  if (loading) {
    return (
      <div className="profile-container">
        <LoadingState label="Loading profile information" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="profile-container">
        <div className="login-alert login-alert-error" style={{ margin: '20px 0' }}>
          <span>{error}</span>
        </div>
        <button
          type="button"
          className="submit-btn"
          style={{ width: '180px' }}
          onClick={fetchProfile}
        >
          Retry
        </button>
      </div>
    );
  }

  const data = profile || authUser;
  const isStudent = Boolean(
    data?.isStudent || data?.role === 'normal-student' || data?.role === 'advising-student',
  );
  const isAdvisingStudent = data?.role === 'advising-student';


  return (
    <div className="profile-container">
      {/* Consolidated Single LinkedIn-Style Profile Card */}
      <div className="profile-linkedin-card">
        {/* Cover Banner */}
        <div className="profile-cover-banner" aria-hidden="true">
          <div className="profile-cover-pattern"></div>
        </div>

        {/* Card Main Body */}
        <div className="profile-card-body">
          {/* Top Row: Avatar & University Brand */}
          <div className="profile-avatar-row">
            <div className="profile-avatar-circle" aria-label={`Avatar for ${data.fullName}`}>
              {getInitials(data.fullName)}
            </div>
            <div className="profile-university-tag">
              <svg className="guc-seal-icon" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M22 10v6M2 10l10-5 10 5-10 5z" />
                <path d="M6 12v5c3 3 9 3 12 0v-5" />
              </svg>
              <span>The German University in Cairo</span>
            </div>
          </div>

          {/* User Primary Identity */}
          <div className="profile-identity-section">
            <h1 className="profile-name">{data.fullName}</h1>

            <div className="profile-location-contact">
              <a href={`mailto:${data.email}`} className="profile-email-link">
                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <rect width="20" height="16" x="2" y="4" rx="2" />
                  <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
                </svg>
                <span>{data.email}</span>
              </a>
            </div>

            {/* Badges Row */}
            <div className="profile-badges-row">
              <span className="role-badge">
                {data.role ? data.role.replace('-', ' ') : 'GUC Member'}
              </span>
            </div>

            {/* Quick Action Pills (LinkedIn Style) */}
            <div className="profile-action-pills">
              <Link to="/schedules" className="profile-pill-btn profile-pill-primary">
                Weekly Schedule
              </Link>
              <Link to="/mails" className="profile-pill-btn profile-pill-secondary">
                Official Mails
              </Link>
              {isAdvisingStudent && (
                <Link to="/advising" className="profile-pill-btn profile-pill-secondary">
                  Advising Portal
                </Link>
              )}
            </div>
          </div>

          {/* Divider */}
          <div className="profile-card-divider" />

          {/* Academic Record & Registration Details */}
          <div className="profile-details-section">
            <h2 className="profile-section-heading">
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1-2.5-2.5Z" />
                <path d="M6 6h10" />
                <path d="M6 10h10" />
              </svg>
              <span>{isStudent ? 'Academic Record & Advising' : 'Staff details'}</span>
            </h2>

            {isStudent ? (
              <div className="profile-grid">
                <div className="profile-field-item">
                  <span className="field-label">Student ID</span>
                  <span className="field-value field-value-highlight font-mono">
                    {data.studentId || 'Not assigned'}
                  </span>
                </div>

                <div className="profile-field-item">
                  <span className="field-label">Student Classification</span>
                  <span className="field-value">
                    {isAdvisingStudent ? 'Advising Student' : 'Normal Student'}
                  </span>
                </div>

                <div className="profile-field-item">
                  <span className="field-label">Major</span>
                  <span className="field-value">{data.major || 'Not set'}</span>
                </div>

                <div className="profile-field-item">
                  <span className="field-label">Semester</span>
                  <span className="field-value">{data.currentSemester ? `Semester ${data.currentSemester}` : 'Not set'}</span>
                </div>

                <div className="profile-field-item">
                  <span className="field-label">Academic Standing</span>
                  <div>
                    <span
                      className={`standing-badge ${
                        data.academicStanding?.toLowerCase().includes('good')
                          ? 'standing-good'
                          : data.academicStanding?.toLowerCase().includes('probation') ? 'standing-probation' : ''
                      }`}
                    >
                      {data.academicStanding || 'Not recorded'}
                    </span>
                  </div>
                </div>

                <div className="profile-field-item">
                  <span className="field-label">Schedule status</span>
                  <span className="field-value" style={{ fontWeight: 600 }}>
                    {data.scheduleStatus || 'Not available'}
                  </span>
                </div>

                {/* Assigned Academic Advisor Box */}
                {isAdvisingStudent && (
                  <div className="advisor-card-box">
                    <div className="advisor-meta">
                      <span className="field-label">Assigned Faculty Advisor</span>
                      {data.assignedAdvisor ? (
                        <>
                          <span className="advisor-name">{data.assignedAdvisor.fullName}</span>
                          <span className="advisor-email">{data.assignedAdvisor.email}</span>
                        </>
                      ) : (
                        <span className="advisor-name" style={{ color: 'var(--text-muted)' }}>
                          No advisor assigned currently
                        </span>
                      )}
                    </div>
                    {data.assignedAdvisor && (
                      <a
                        href={`mailto:${data.assignedAdvisor.email}`}
                        className="advisor-contact-btn"
                      >
                        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <rect width="20" height="16" x="2" y="4" rx="2" />
                          <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
                        </svg>
                        <span>Contact Advisor</span>
                      </a>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="profile-grid">
                <div className="profile-field-item">
                  <span className="field-label">Assigned Role</span>
                  <span className="field-value field-value-highlight" style={{ textTransform: 'capitalize' }}>
                    {data.role?.replace('-', ' ')}
                  </span>
                </div>
                <div className="profile-field-item">
                  <span className="field-label">Institutional Domain</span>
                  <span className="field-value">{data.email?.split('@')[1] || 'Not available'}</span>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {isStudent && (
        <section id="calendar-sync" className="profile-section-card">
          <CalendarIntegrationPanel />
        </section>
      )}
    </div>
  );
}
