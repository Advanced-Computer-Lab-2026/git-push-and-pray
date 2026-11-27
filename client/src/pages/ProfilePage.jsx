import { useEffect, useState } from 'react';
import CalendarIntegrationPanel from '../components/calendar/CalendarIntegrationPanel';
import LoadingState from '../components/common/LoadingState';
import { ROLES } from '../constants/roles';
import { userService } from '../services/userService';
import './ProfilePage.css';

const getInitials = (name = '') =>
  name.trim().split(/\s+/).slice(0, 2).map((word) => word[0]).join('').toUpperCase();

export default function ProfilePage() {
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
        setError('Could not load your profile.');
      }
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Could not load your profile.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchProfile(); }, []);

  if (loading) {
    return <div className="profile-container"><LoadingState label="Loading profile" /></div>;
  }

  if (error) {
    return (
      <div className="profile-container">
        <div className="profile-error" role="alert">{error}</div>
        <button type="button" className="btn-secondary btn-sm" onClick={fetchProfile}>Retry</button>
      </div>
    );
  }

  const isAdvisingStudent = profile.role === ROLES.ADVISING_STUDENT;
  const isStudent = profile.isStudent || isAdvisingStudent || profile.role === ROLES.NORMAL_STUDENT;
  const role = profile.role.replaceAll('-', ' ');
  const studentType = profile.studentType || role;
  const studentTypeLabel = /\bstudent\b/i.test(studentType) ? studentType : `${studentType} student`;
  const academicFields = [
    ['Student ID', profile.studentId || 'Not assigned'],
    ['Student type', studentTypeLabel],
    ['Major', profile.major || 'Not recorded'],
    ['Semester', profile.currentSemester ?? 'Not recorded'],
    ['Academic standing', profile.academicStanding || 'Not recorded'],
    ['Schedule status', profile.scheduleStatus || 'Not available'],
  ];

  return (
    <div className="profile-container">
      <header className="profile-identity">
        <span className="profile-avatar" aria-hidden="true">{getInitials(profile.fullName)}</span>
        <div className="profile-identity-details">
          <span className="profile-role">{role}</span>
          <h1>{profile.fullName}</h1>
          <a className="profile-email-link" href={`mailto:${profile.email}`}>{profile.email}</a>
        </div>
      </header>

      {isStudent ? (
        <div className="profile-record">
          <section className="profile-academics" aria-labelledby="profile-academics-heading">
            <h2 id="profile-academics-heading">Academic record</h2>
            <dl className="profile-grid">
              {academicFields.map(([label, value]) => (
                <div className="profile-field" key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
              {isAdvisingStudent ? (
                <div className="profile-field profile-advisor">
                  <dt>Assigned advisor</dt>
                  <dd>
                    {profile.assignedAdvisor ? (
                      <>
                        <span>{profile.assignedAdvisor.fullName}</span>
                        <a href={`mailto:${profile.assignedAdvisor.email}`}>{profile.assignedAdvisor.email}</a>
                      </>
                    ) : 'Unassigned'}
                  </dd>
                </div>
              ) : null}
            </dl>
          </section>

          <div id="calendar-sync" className="profile-calendar">
            <CalendarIntegrationPanel />
          </div>
        </div>
      ) : null}
    </div>
  );
}
