import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useState, useRef, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { NotificationProvider } from '../../context/NotificationContext';
import { MailProvider, useMail } from '../../context/MailContext';
import NotificationBell from '../notifications/NotificationBell';
import { getNavigationLinks } from './navigation';
import { getNavLinkIcon } from './navIcons';
import './AppShell.css';


const within = (pathname, path) => pathname === path || pathname.startsWith(`${path}/`);
const isActive = (pathname, link) =>
  (link.match || [link.to]).some((path) => within(pathname, path)) &&
  !(link.exclude || []).some((path) => within(pathname, path));

const initialsOf = (name, email) => {
  const source = (name || email || '').trim();
  if (!source) return '?';
  if (!source.includes(' ') && source.includes('@')) {
    const local = source.split('@')[0].split(/[._-]+/).filter(Boolean);
    return local.slice(0, 2).map((part) => part[0].toUpperCase()).join('');
  }
  return source
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join('');
};

function MailsBadge() {
  const { unreadCount } = useMail();
  return unreadCount > 0 ? <span className="sidebar-mail-badge">{unreadCount}</span> : null;
}

export default function AppShell() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const role = user?.role?.toLowerCase();
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false);
  const profileMenuRef = useRef(null);
  const links = getNavigationLinks(role);

  // Close profile dropdown on outside click (LinkedIn pattern)
  useEffect(() => {
    if (!isProfileMenuOpen) return undefined;
    const handleClickOutside = (e) => {
      if (profileMenuRef.current && !profileMenuRef.current.contains(e.target)) {
        setIsProfileMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isProfileMenuOpen]);

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <NotificationProvider>
      <MailProvider>
        <div className="app-shell">
          {/* Topbar: University Branding on Left, Notifications & Profile as Top-Right Icons */}
          <header className="app-topbar">
            <div className="topbar-left">
              <button
                type="button"
                className="sidebar-toggle-btn"
                aria-label={isSidebarOpen ? 'Close sidebar menu' : 'Open sidebar menu'}
                aria-expanded={isSidebarOpen}
                onClick={() => setIsSidebarOpen((prev) => !prev)}
              >
                <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <line x1="3" y1="12" x2="21" y2="12" />
                  <line x1="3" y1="6" x2="21" y2="6" />
                  <line x1="3" y1="18" x2="21" y2="18" />
                </svg>
              </button>

              <Link to="/dashboard" className="topbar-brand">
                <span className="brand-mark-tile" aria-hidden="true">
                  <svg viewBox="0 0 24 24" fill="none" width="22" height="22">
                    <circle cx="12" cy="12" r="9" stroke="var(--gold)" strokeWidth="2" strokeDasharray="3 2" />
                    <path d="M12 6.5v5.5l3.5 2" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                    <circle cx="12" cy="12" r="1.75" fill="var(--gold)" />
                  </svg>
                </span>
                <div className="brand-titles">
                  <span className="brand-main">KRONO</span>
                  <span className="brand-sub">Academic Operating System · GUC</span>
                </div>
              </Link>
            </div>

            {/* Top-Right Icons: Notifications & Profile Dropdown (LinkedIn Pattern) */}
            <div className="topbar-right">
              <div className="topbar-action-item">
                <NotificationBell />
              </div>

              {user && (
                <div className="topbar-profile-container" ref={profileMenuRef}>
                  <button
                    type="button"
                    className={`topbar-profile-btn ${isProfileMenuOpen ? 'is-active' : ''}`}
                    onClick={() => setIsProfileMenuOpen((prev) => !prev)}
                    aria-haspopup="true"
                    aria-expanded={isProfileMenuOpen}
                    aria-label="User account menu"
                    title="User account menu"
                  >
                    <span className="topbar-avatar" aria-hidden="true">
                      {initialsOf(user.fullName, user.email)}
                    </span>
                    <div className="topbar-user-text">
                      <span className="topbar-user-name">{user.fullName || user.email}</span>
                      <span className="topbar-user-role">{user.role?.replace('-', ' ')}</span>
                    </div>
                    <svg
                      viewBox="0 0 24 24"
                      width="13"
                      height="13"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                      className={`profile-caret-icon ${isProfileMenuOpen ? 'open' : ''}`}
                    >
                      <polyline points="6 9 12 15 18 9" />
                    </svg>
                  </button>

                  {/* LinkedIn-Style Profile Popover Menu */}
                  {isProfileMenuOpen && (
                    <div className="profile-dropdown-menu" role="menu" aria-label="Profile navigation menu">
                      <div className="profile-dropdown-user-card">
                        <div className="dropdown-user-header">
                          <span className="dropdown-avatar" aria-hidden="true">
                            {initialsOf(user.fullName, user.email)}
                          </span>
                          <div className="dropdown-user-details">
                            <strong className="dropdown-user-name">{user.fullName || 'User'}</strong>
                            <span className="dropdown-user-email">{user.email}</span>
                            <span className="dropdown-role-tag">{user.role?.replace('-', ' ')}</span>
                          </div>
                        </div>
                        <Link
                          to="/profile"
                          className="dropdown-view-profile-btn"
                          onClick={() => setIsProfileMenuOpen(false)}
                        >
                          View Profile
                        </Link>
                      </div>

                      <div className="profile-dropdown-divider" />

                      <div className="profile-dropdown-links">
                        <Link
                          to="/dashboard"
                          className="profile-dropdown-item"
                          onClick={() => setIsProfileMenuOpen(false)}
                        >
                          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <rect x="3" y="3" width="7" height="7" /><rect x="14" y="3" width="7" height="7" /><rect x="14" y="14" width="7" height="7" /><rect x="3" y="14" width="7" height="7" />
                          </svg>
                          <span>Workspace Dashboard</span>
                        </Link>
                        <Link
                          to="/mails"
                          className="profile-dropdown-item"
                          onClick={() => setIsProfileMenuOpen(false)}
                        >
                          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <rect x="2" y="4" width="20" height="16" rx="2" /><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
                          </svg>
                          <span>Mails Inbox</span>
                        </Link>
                      </div>

                      <div className="profile-dropdown-divider" />

                      {/* Sign Out inside the Profile Popover (LinkedIn Reference) */}
                      <button
                        type="button"
                        className="profile-dropdown-signout-btn"
                        onClick={() => {
                          setIsProfileMenuOpen(false);
                          handleLogout();
                        }}
                      >
                        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="M15.5 8.5 19 12l-3.5 3.5M19 12H9m1-7H6a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h4" />
                        </svg>
                        <span>Sign out</span>
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </header>

          {/* Main App Layout: Hover-Collapsible Sidebar + Right Main Content */}
          <div className="app-layout">
            {isSidebarOpen && (
              <div
                className="sidebar-backdrop"
                aria-hidden="true"
                onClick={() => setIsSidebarOpen(false)}
              />
            )}

            <aside
              className={`app-sidebar ${isSidebarOpen ? 'is-open' : ''}`}
              aria-label="Sidebar navigation"
            >
              <div className="sidebar-header">
                <span className="sidebar-role-badge">{user?.role?.replace('-', ' ') || 'Workspace'}</span>
              </div>

              <nav className="sidebar-nav">
                {links.map((link) => {
                  const active = isActive(pathname, link);
                  return (
                    <Link
                      key={link.to}
                      to={link.to}
                      className={`sidebar-nav-link ${link.isMail ? 'mails-nav-link' : ''} ${active ? 'active' : ''}`}
                      aria-current={active ? 'page' : undefined}
                      onClick={() => setIsSidebarOpen(false)}
                    >
                      <span className="sidebar-link-icon" aria-hidden="true">
                        {getNavLinkIcon(link.to, link.label)}
                      </span>
                      <span className="sidebar-link-label">{link.label}</span>
                      {link.isMail && <MailsBadge />}
                    </Link>
                  );
                })}
              </nav>

              <div className="sidebar-footer">
                <span className="sidebar-footer-text">German University in Cairo</span>
              </div>
            </aside>

            <main className="app-main-content">
              <Outlet />
            </main>
          </div>
        </div>
      </MailProvider>
    </NotificationProvider>
  );
}
