import { Link, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { NotificationProvider } from '../../context/NotificationContext';
import { MailProvider, useMail } from '../../context/MailContext';
import NotificationBell from '../notifications/NotificationBell';
import './AppShell.css';

function MailsNavLink() {
  const { unreadCount } = useMail();
  return (
    <Link to="/mails" className="nav-link mails-nav-link" title="Institutional Mails">
      <span>Mails</span>
      {unreadCount > 0 && <span className="nav-mail-badge">{unreadCount}</span>}
    </Link>
  );
}

export default function AppShell() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const role = user?.role?.toLowerCase();

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <NotificationProvider>
      <MailProvider>
        <div className="app-shell">
          <header className="app-header">
            <div className="app-brand">
              <Link to="/dashboard" className="brand-link">
                <span>🏛️ GUC Schedule Portal</span>
              </Link>
              <span className="brand-badge">Sprint 1</span>
            </div>

            <nav className="app-nav" aria-label="Main navigation">
              <Link to="/dashboard" className="nav-link">Dashboard</Link>
              <Link to="/notifications" className="nav-link">Notifications</Link>
              <MailsNavLink />
              <Link to="/students" className="nav-link">Students</Link>
            <Link to="/schedules" className="nav-link">Schedules</Link>
            <Link to="/catalogue" className="nav-link">Catalogue</Link>
            <Link to="/requests" className="nav-link">Requests</Link>
            <Link to="/finance" className="nav-link">Finance</Link>
            <Link to="/graduation" className="nav-link">Graduation</Link>
            {role === 'advisor' && (
              <>
                <Link to="/advisor/students" className="nav-link">Advisees</Link>
                <Link to="/advising" className="nav-link">Advising</Link>
                <Link to="/advisors/courses" className="nav-link">Mandatory Courses</Link>
              </>
            )}
            {role === 'administrator' && (
              <Link to="/admin/courses/import" className="nav-link">Import Courses</Link>
            )}
            {role === 'coordinator' && (
              <>
                <Link to="/advising" className="nav-link">Advising</Link>
                <Link to="/advisors" className="nav-link">Advisor Management</Link>
                <Link to="/advisors/courses" className="nav-link">Mandatory Courses</Link>
                <Link to="/catalogue/templates" className="nav-link">Schedule Templates</Link>
              </>
            )}
            {role === 'advising-student' && (
              <Link to="/wallet" className="nav-link">My Wallet</Link>
            )}
            <Link to="/settings" className="nav-link">Profile & Settings</Link>
          </nav>

          <div className="user-profile-controls">
            <NotificationBell />
            {user && (
              <Link to="/settings" className="user-badge-info" title="View profile details">
                <span className="user-name-text">{user.fullName || user.email}</span>
                <span className="user-role-tag">{user.role?.replace('-', ' ')}</span>
              </Link>
            )}
            <button
              type="button"
              className="logout-action-btn"
              onClick={handleLogout}
              title="Log out and terminate active session"
            >
              <span aria-hidden="true">⎋</span>
              <span>Sign Out</span>
            </button>
          </div>
        </header>

        <main className="app-main">
          <Outlet />
        </main>
      </div>
      </MailProvider>
    </NotificationProvider>
  );
}
