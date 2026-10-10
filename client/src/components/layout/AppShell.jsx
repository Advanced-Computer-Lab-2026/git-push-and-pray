import { Link, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { NotificationProvider } from '../../context/NotificationContext';
import NotificationBell from '../notifications/NotificationBell';
import './AppShell.css';

export default function AppShell() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  /**
   * Requirement 3: User Logout Action
   * 
   * Educational note:
   * Calling logout purges client-side authorization headers, resets memory state,
   * clears storage tokens, and replaces the window history state with '/login'.
   * Replacing the history state guarantees that hitting the browser back button
   * will not revisit cached protected views.
   */
  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <NotificationProvider>
      <div className="app-shell">
        <header className="app-header">
          <div className="app-brand">
            <Link to="/dashboard" className="brand-link">
              <span>🏛️ GUC Schedule Portal</span>
            </Link>
            <span className="brand-badge">Sprint 1</span>
          </div>

          <nav className="app-nav">
            <Link to="/dashboard" className="nav-link">Dashboard</Link>
            <Link to="/notifications" className="nav-link">Notifications</Link>
            <Link to="/students" className="nav-link">Students</Link>
            <Link to="/schedules" className="nav-link">Schedules</Link>
            <Link to="/catalogue" className="nav-link">Catalogue</Link>
            <Link to="/requests" className="nav-link">Requests</Link>
            <Link to="/finance" className="nav-link">Finance</Link>
            <Link to="/graduation" className="nav-link">Graduation</Link>
            {(user?.role === 'advisor' || user?.role === 'coordinator') && (
              <>
                <Link to="/advising" className="nav-link">Advising</Link>
                <Link to="/advisors/courses" className="nav-link">Mandatory Courses</Link>
              </>
            )}
            {user?.role === 'coordinator' && (
              <Link to="/advisors" className="nav-link">Advisor Management</Link>
            )}
            {user?.role === 'advising-student' && (
              <Link to="/advisors/wallet" className="nav-link">My Wallet</Link>
            )}
            <Link to="/settings" className="nav-link">Profile & Settings</Link>
          </nav>

          <div className="user-profile-controls">
            {/* One provider shares updates between the inbox and the header badge. */}
            <NotificationBell />

            {user && (
              <Link
                to="/settings"
                className="user-badge-info"
                style={{ textDecoration: 'none', cursor: 'pointer' }}
                title="Click to view full profile details"
              >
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
              <span>⎋</span>
              <span>Sign Out</span>
            </button>
          </div>
        </header>

        <main className="app-main">
          <Outlet />
        </main>
      </div>
    </NotificationProvider>
  );
}
