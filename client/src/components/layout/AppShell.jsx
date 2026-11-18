import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { NotificationProvider } from '../../context/NotificationContext';
import { MailProvider, useMail } from '../../context/MailContext';
import NotificationBell from '../notifications/NotificationBell';
import { getNavigationLinks } from './navigation';
import './AppShell.css';

const within = (pathname, path) => pathname === path || pathname.startsWith(`${path}/`);
const isActive = (pathname, link) =>
  (link.match || [link.to]).some((path) => within(pathname, path)) &&
  !(link.exclude || []).some((path) => within(pathname, path));

function MailsBadge() {
  const { unreadCount } = useMail();
  return unreadCount > 0 ? <span className="nav-mail-badge">{unreadCount}</span> : null;
}

export default function AppShell() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const role = user?.role?.toLowerCase();
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const links = getNavigationLinks(role);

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
                <span>GUC Schedule Portal</span>
              </Link>
            </div>

            <button
              type="button"
              className="sidebar-toggle"
              aria-expanded={isSidebarOpen}
              aria-controls="workspace-sidebar"
              onClick={() => setIsSidebarOpen((open) => !open)}
            >
              {isSidebarOpen ? 'Close menu' : 'Menu'}
            </button>

            <div className="user-profile-controls">
              <NotificationBell />
              {user && (
                <Link to="/profile" className="user-badge-info" title="View profile details">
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
                <span className="logout-label">Sign Out</span>
              </button>
            </div>

          </header>

          <div className="app-layout">
            <aside id="workspace-sidebar" className={`app-sidebar${isSidebarOpen ? ' is-open' : ''}`}>
              <p className="sidebar-heading">Workspace</p>
              <nav className="sidebar-nav" aria-label="Workspace navigation">
                {links.map((link) => {
                  const active = isActive(pathname, link);
                  return (
                    <Link
                      key={link.to}
                      to={link.to}
                      className={`nav-link${link.isMail ? ' mails-nav-link' : ''}${active ? ' active' : ''}`}
                      aria-current={active ? 'page' : undefined}
                      onClick={() => setIsSidebarOpen(false)}
                    >
                      <span>{link.label}</span>
                      {link.isMail && <MailsBadge />}
                    </Link>
                  );
                })}
              </nav>
            </aside>

            <main className="app-main">
              <Outlet />
            </main>
          </div>
        </div>
      </MailProvider>
    </NotificationProvider>
  );
}
