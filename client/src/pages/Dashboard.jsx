import { Link } from 'react-router-dom';
import { useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { ROLES } from '../constants/roles';

// Where each role starts: one primary action plus the main shortcuts. Everything else is in the side navigation.
const SHORTCUTS = {
  [ROLES.NORMAL_STUDENT]: [
    { to: '/schedules', label: 'View my weekly schedule', primary: true },
    { to: '/my-courses', label: 'Course details' },
    { to: '/swap-groups', label: 'Eligible swap groups' },
  ],
  [ROLES.ADVISING_STUDENT]: [
    { to: '/schedules', label: 'View my weekly schedule', primary: true },
    { to: '/preferences', label: 'Scheduling preferences' },
    { to: '/advising', label: 'My advisor' },
    { to: '/transcript', label: 'Transcript' },
  ],
  [ROLES.ADVISOR]: [
    { to: '/advisor/students', label: 'Open advising students', primary: true },
    { to: '/advising', label: 'Look up scheduling preferences' },
    { to: '/advisors/courses', label: 'Mandatory-course candidates' },
  ],
  [ROLES.COORDINATOR]: [
    { to: '/students', label: 'Open student directory', primary: true },
    { to: '/catalogue/templates', label: 'Schedule templates' },
    { to: '/assign-advisor', label: 'Assign advisors' },
  ],
  [ROLES.ADMINISTRATOR]: [
    { to: '/admin/courses/import', label: 'Import courses', primary: true },
    { to: '/catalogue', label: 'Catalogue & terms' },
    { to: '/students', label: 'Student directory' },
  ],
};

export default function Dashboard() {
  const { user } = useAuth();

  useEffect(() => {
    document.title = 'Dashboard · GUC Schedule';
  }, []);

  const shortcuts = SHORTCUTS[user?.role?.toLowerCase()] || [];

  return (
    <section className="page dashboard-page">
      <header className="page-header-container">
        <div className="page-title-group">
          <h1>Welcome{user?.fullName ? `, ${user.fullName}` : ''}</h1>
          <p className="page-subtitle">
            You are signed in as <strong>{user?.role?.replace('-', ' ')}</strong>. Use the navigation or the shortcuts below.
          </p>
        </div>
      </header>

      {shortcuts.length > 0 && (
        <nav className="detail-actions" aria-label="Shortcuts">
          {shortcuts.map((shortcut) => (
            <Link key={shortcut.to} to={shortcut.to} className={shortcut.primary ? 'btn-primary' : 'btn-secondary'}>
              {shortcut.label}
            </Link>
          ))}
        </nav>
      )}
    </section>
  );
}
