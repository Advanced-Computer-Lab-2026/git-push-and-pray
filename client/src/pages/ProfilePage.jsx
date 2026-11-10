import { useState, useEffect } from 'react';
import { userService } from '../services/userService';
import { useAuth } from '../context/AuthContext';
import StatusChip from '../components/common/StatusChip';
import { ErrorState, LoadingSkeleton } from '../components/common/States';
import './ProfilePage.css';

/**
 * Requirement 4: View Profile Information Page
 *
 * - Common attributes (name, GUC email, role) for every authenticated user.
 * - Student-only attributes (ID, type, major, semester, standing, advisor, schedule status).
 * - Reads /users/profile/me, so identity is bound to the authenticated session.
 * There is no profile-update endpoint, so the page is read-only by design.
 */
const getInitials = (name) => {
  if (!name) return 'U';
  return name
    .split(' ')
    .map((part) => part[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
};

function Field({ label, children }) {
  return (
    <div className="profile-field">
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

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
    document.title = 'Profile · GUC Schedule';
    fetchProfile();
  }, []);

  if (loading) {
    return (
      <section className="profile-container">
        <LoadingSkeleton lines={6} label="Loading profile information" />
      </section>
    );
  }

  if (error) {
    return (
      <section className="profile-container">
        <ErrorState title="Profile unavailable" message={error} onRetry={fetchProfile} />
      </section>
    );
  }

  const data = profile || authUser;
  const isAdvising = data.role === 'advising-student';
  const good = data.academicStanding?.toLowerCase().includes('good');

  return (
    <section className="profile-container">
      <header className="profile-header">
        <span className="profile-avatar-circle" aria-hidden="true">{getInitials(data.fullName)}</span>
        <div className="profile-header-info">
          <h1 className="profile-name">{data.fullName}</h1>
          <p className="profile-email">{data.email}</p>
          <p className="profile-chips">
            <StatusChip tone="info">{data.role ? data.role.replace('-', ' ') : 'GUC Member'}</StatusChip>
            <StatusChip tone="success">Active account</StatusChip>
          </p>
        </div>
        {data.assignedAdvisor && isAdvising && (
          <a href={`mailto:${data.assignedAdvisor.email}`} className="btn-secondary profile-cta">
            Contact advisor
          </a>
        )}
      </header>

      {data.isStudent ? (
        <>
          <section className="profile-section" aria-labelledby="profile-academic">
            <h2 id="profile-academic">Academic record</h2>
            <dl className="profile-list">
              <Field label="Student ID">{data.studentId || 'Not assigned'}</Field>
              <Field label="Classification">{isAdvising ? 'Advising student' : 'Normal student'}</Field>
              <Field label="Major">{data.major || 'Not set'}</Field>
              <Field label="Current semester">{data.currentSemester ? `Semester ${data.currentSemester}` : 'Not set'}</Field>
              <Field label="Academic standing">
                {data.academicStanding ? (
                  <StatusChip tone={good ? 'success' : 'warning'}>{data.academicStanding}</StatusChip>
                ) : (
                  'Not set'
                )}
              </Field>
              <Field label="Schedule status">{data.scheduleStatus || 'Not started'}</Field>
            </dl>
          </section>

          {isAdvising && (
            <section className="profile-section" aria-labelledby="profile-advisor">
              <h2 id="profile-advisor">Faculty advisor</h2>
              {data.assignedAdvisor ? (
                <dl className="profile-list">
                  <Field label="Name">{data.assignedAdvisor.fullName}</Field>
                  <Field label="Email">
                    <a href={`mailto:${data.assignedAdvisor.email}`}>{data.assignedAdvisor.email}</a>
                  </Field>
                </dl>
              ) : (
                <p className="muted">No advisor assigned currently.</p>
              )}
            </section>
          )}
        </>
      ) : (
        <section className="profile-section" aria-labelledby="profile-staff">
          <h2 id="profile-staff">Institutional details</h2>
          <dl className="profile-list">
            <Field label="Assigned role"><span className="profile-role">{data.role?.replace('-', ' ')}</span></Field>
            <Field label="Institutional domain">GUC staff (@guc.edu.eg)</Field>
            <Field label="Account verification">Active and verified</Field>
            <Field label="Access scope">Departmental timetable and advising portal</Field>
          </dl>
        </section>
      )}
    </section>
  );
}
