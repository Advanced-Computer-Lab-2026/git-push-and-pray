import { useState, useEffect } from 'react';
import { userService } from '../services/userService';
import { useAuth } from '../context/AuthContext';
import './ProfilePage.css';

/**
 * Requirement 4: View Profile Information Page
 * 
 * Educational note:
 * - Common Attributes: Full Name, GUC Email, and assigned Role are displayed for all authenticated users.
 * - Student-Specific Attributes: Student ID, Student Type, Major, Current Semester,
 *   Academic Standing, Assigned Advisor, and Schedule Status are rendered exclusively for Normal
 *   and Advising students.
 * - Strict Privacy: Queries the backend /users/profile/me endpoint, binding identity directly to
 *   the authenticated JWT session so users cannot inspect or tamper with other profiles.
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
      <div className="profile-container" style={{ textAlign: 'center', padding: '60px 0' }}>
        <p style={{ color: '#90CAF9', fontSize: '16px' }}>Loading profile information...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="profile-container">
        <div className="login-alert login-alert-error" style={{ margin: '20px 0' }}>
          <span>⚠️</span>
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

  return (
    <div className="profile-container">
      {/* 1. Common Profile Header (All Users) */}
      <div className="profile-header-card">
        <div className="profile-avatar-circle">
          {getInitials(data.fullName)}
        </div>
        <div className="profile-header-info">
          <h1 className="profile-name">{data.fullName}</h1>
          <div className="profile-email">
            <span>✉️</span>
            <span>{data.email}</span>
          </div>
          <div className="profile-badge-row">
            <span className="role-badge">
              {data.role ? data.role.replace('-', ' ') : 'GUC Member'}
            </span>
            <span className="status-badge status-active">
              ● Active Account
            </span>
          </div>
        </div>
      </div>

      {/* 2. Student-Specific Academic Details (Normal Students & Advising Students) */}
      {data.isStudent && (
        <div className="profile-section-card">
          <div className="section-title-row">
            <h2 className="section-title">
              <span>🎓</span>
              <span>Academic Record & Advising Status</span>
            </h2>
            <span className="role-badge" style={{ borderColor: '#2196F3', color: '#90CAF9' }}>
              {data.role === 'advising-student' ? 'Advising' : 'Normal'} Track
            </span>
          </div>

          <div className="profile-grid">
            <div className="profile-field-item">
              <span className="field-label">Student ID</span>
              <span className="field-value field-value-highlight">
                {data.studentId || 'Not assigned'}
              </span>
            </div>

            <div className="profile-field-item">
              <span className="field-label">Student Classification</span>
              <span className="field-value">
                {data.role === 'advising-student' ? 'Advising Student' : 'Normal Student'}
              </span>
            </div>

            <div className="profile-field-item">
              <span className="field-label">Major & Department</span>
              <span className="field-value">{data.major || 'Not set'}</span>
            </div>

            <div className="profile-field-item">
              <span className="field-label">Current Academic Semester</span>
              <span className="field-value">{data.currentSemester ? `Semester ${data.currentSemester}` : 'Not set'}</span>
            </div>

            <div className="profile-field-item">
              <span className="field-label">Academic Standing</span>
              <div>
                <span
                  className={`standing-badge ${
                    data.academicStanding?.toLowerCase().includes('good')
                      ? 'standing-good'
                      : 'standing-probation'
                  }`}
                >
                  {data.academicStanding || 'Not set'}
                </span>
              </div>
            </div>

            <div className="profile-field-item">
              <span className="field-label">Schedule Registration Status</span>
              <span className="field-value" style={{ color: '#90CAF9', fontWeight: 600 }}>
                {data.scheduleStatus || 'Not started'}
              </span>
            </div>

            {/* Assigned Academic Advisor Box: advising students only (normal students have no advisor) */}
            {data.role === 'advising-student' && (
              <div className="advisor-card-box">
                <div className="advisor-meta">
                  <span className="field-label" style={{ color: '#90CAF9' }}>Assigned Faculty Advisor</span>
                  {data.assignedAdvisor ? (
                    <>
                      <span className="advisor-name">{data.assignedAdvisor.fullName}</span>
                      <span className="advisor-email">{data.assignedAdvisor.email}</span>
                    </>
                  ) : (
                    <span className="advisor-name" style={{ color: '#627080' }}>
                      No advisor assigned currently
                    </span>
                  )}
                </div>
                {data.assignedAdvisor && (
                  <a
                    href={`mailto:${data.assignedAdvisor.email}`}
                    className="advisor-contact-btn"
                  >
                    <span>✉️</span>
                    <span>Contact Advisor</span>
                  </a>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 3. Staff / Administrator Details Card (Advisor, Coordinator, Administrator) */}
      {!data.isStudent && (
        <div className="profile-section-card">
          <div className="section-title-row">
            <h2 className="section-title">
              <span>🏛️</span>
              <span>Institutional Staff Details</span>
            </h2>
          </div>
          <div className="profile-grid">
            <div className="profile-field-item">
              <span className="field-label">Assigned Role</span>
              <span className="field-value field-value-highlight" style={{ textTransform: 'capitalize' }}>
                {data.role?.replace('-', ' ')}
              </span>
            </div>
            <div className="profile-field-item">
              <span className="field-label">Institutional Domain</span>
              <span className="field-value">GUC Staff (@guc.edu.eg)</span>
            </div>
            <div className="profile-field-item">
              <span className="field-label">Account Verification</span>
              <span className="field-value" style={{ color: '#6ee7b7' }}>Active & Verified</span>
            </div>
            <div className="profile-field-item">
              <span className="field-label">Advising Access Scope</span>
              <span className="field-value">Departmental Timetable & Advising Portal</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
