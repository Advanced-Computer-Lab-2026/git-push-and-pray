import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useState, useRef, useEffect } from 'react';
import { distinctRoleLabel } from '../../constants/roles';
import { useAuth } from '../../context/AuthContext';
import { NotificationProvider } from '../../context/NotificationContext';
import { MailProvider, useMail } from '../../context/MailContext';
import NotificationBell from '../notifications/NotificationBell';
import { getNavigationSections } from './navigation';
import { getNavLinkIcon } from './navIcons';
import BrandLogo, { BRAND_NAME, BRAND_TAGLINE } from '../brand/BrandLogo';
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

// Unread mail count, shown in the profile menu now that Mails left the sidebar.
function MailsBadge() {
  const { unreadCount } = useMail();
  return unreadCount > 0
    ? <span className="profile-dropdown-badge" aria-label={`${unreadCount} unread`}>{unreadCount}</span>
    : null;
}

// A small dot on the avatar so unread mail is still noticeable at a glance.
function MailsDot() {
  const { unreadCount } = useMail();
  return unreadCount > 0 ? <span className="topbar-avatar-dot" aria-hidden="true" /> : null;
}

const ChevronIcon = () => (
  <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <polyline points="6 9 12 15 18 9" />
  </svg>
);

export default function AppShell() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const onDashboard = pathname.replace(/\/+$/, '') === '/dashboard';
  const role = user?.role?.toLowerCase();
  const roleLabel = distinctRoleLabel(user?.fullName, role);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false);
  const [collapsedSections, setCollapsedSections] = useState({});
  const profileMenuRef = useRef(null);
  const sidebarToggleRef = useRef(null);
  const profileToggleRef = useRef(null);
  const [compact, setCompact] = useState(() => window.matchMedia('(max-width: 768px)').matches);
  useEffect(() => {
    const media = window.matchMedia('(max-width: 768px)');
    const resize = () => {
      setCompact(media.matches);
      if (!media.matches) setIsSidebarOpen(false);
    };
    media.addEventListener('change', resize);
    return () => media.removeEventListener('change', resize);
  }, []);

  useEffect(() => {
    if (!isProfileMenuOpen && !isSidebarOpen) return;
    const close = event => {
      if (event.key !== 'Escape') return;
      if (isProfileMenuOpen) {
        setIsProfileMenuOpen(false);
        profileToggleRef.current?.focus();
      } else {
        setIsSidebarOpen(false);
        sidebarToggleRef.current?.focus();
      }
    };
    document.addEventListener('keydown', close);
    return () => document.removeEventListener('keydown', close);
  }, [isProfileMenuOpen, isSidebarOpen]);

  const sections = getNavigationSections(role);
  const activeSectionId = sections.find((section) => section.links.some((link) => isActive(pathname, link)))?.id;

  // The section holding the current page always opens, so the active link is never hidden.
  useEffect(() => {
    if (!activeSectionId) return;
    setCollapsedSections((prev) => (prev[activeSectionId] ? { ...prev, [activeSectionId]: false } : prev));
  }, [activeSectionId]);

  const toggleSection = (id) => setCollapsedSections((prev) => ({ ...prev, [id]: !prev[id] }));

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
          <a className="shell-skip" href="#workspace-content">Skip to content</a>
          {/* Topbar: University Branding on Left, Notifications & Profile as Top-Right Icons */}
          <header className="app-topbar">
            <div className="topbar-left">
              <button
                type="button"
                className="sidebar-toggle-btn"
                ref={sidebarToggleRef}
                aria-controls="workspace-sidebar"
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

              <Link to="/dashboard" className="topbar-brand" aria-label={`${BRAND_NAME} home`}>
                <BrandLogo tone="dark" size="sm" />
                <span className="brand-sub">{BRAND_TAGLINE}</span>
              </Link>
            </div>

            {/* Top-Right Icons: Notifications & Profile Dropdown (LinkedIn Pattern) */}
            <div className="topbar-right">
              {!onDashboard && <div className="topbar-action-item">
                <NotificationBell />
              </div>}

              {user && (
                <div className="topbar-profile-container" ref={profileMenuRef}>
                  <button
                    type="button"
                    ref={profileToggleRef}
                    className={`topbar-profile-btn ${isProfileMenuOpen ? 'is-active' : ''}`}
                    onClick={() => setIsProfileMenuOpen((prev) => !prev)}
                    aria-haspopup="true"
                    aria-expanded={isProfileMenuOpen}
                    aria-label="User account menu"
                    title="User account menu"
                  >
                    <span className="topbar-avatar" aria-hidden="true">
                      {initialsOf(user.fullName, user.email)}
                      {!onDashboard && <MailsDot />}
                    </span>
                    <div className="topbar-user-text">
                      <span className="topbar-user-name">{user.fullName || user.email}</span>
                      {roleLabel && <span className="topbar-user-role">{roleLabel}</span>}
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
                            {roleLabel && <span className="dropdown-role-tag">{roleLabel}</span>}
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
                        {!onDashboard && <Link
                          to="/mails"
                          className="profile-dropdown-item"
                          onClick={() => setIsProfileMenuOpen(false)}
                        >
                          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <rect x="2" y="4" width="20" height="16" rx="2" /><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
                          </svg>
                          <span>Mails Inbox</span>
                          <MailsBadge />
                        </Link>}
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
              id="workspace-sidebar"
              inert={compact && !isSidebarOpen ? '' : undefined}
              aria-label="Sidebar navigation"
            >
              <div className="sidebar-header">
                <span className="sidebar-role-badge">{user?.role?.replace('-', ' ') || 'Workspace'}</span>
              </div>

              <nav className="sidebar-nav">
                {sections.map((section) => {
                  const open = !collapsedSections[section.id];
                  const bodyId = `sidebar-section-${section.id}`;
                  const linkList = section.links.map((link) => {
                    const active = isActive(pathname, link);
                    return (
                      <Link
                        key={link.to}
                        to={link.to}
                        className={`sidebar-nav-link ${active ? 'active' : ''}`}
                        aria-current={active ? 'page' : undefined}
                        onClick={() => setIsSidebarOpen(false)}
                      >
                        <span className="sidebar-link-icon" aria-hidden="true">
                          {getNavLinkIcon(link.to, link.label)}
                        </span>
                        <span className="sidebar-link-label">{link.label}</span>
                      </Link>
                    );
                  });

                  if (!section.label) {
                    return <div key={section.id} className="sidebar-section sidebar-section-plain">{linkList}</div>;
                  }

                  return (
                    <div key={section.id} className={`sidebar-section ${open ? 'is-open' : ''}`}>
                      <button
                        type="button"
                        className="sidebar-section-toggle"
                        aria-expanded={open}
                        aria-controls={bodyId}
                        onClick={() => toggleSection(section.id)}
                      >
                        <span className="sidebar-section-label">{section.label}</span>
                        <span className="sidebar-section-count" aria-hidden="true">{section.links.length}</span>
                        <span className="sidebar-section-chevron"><ChevronIcon /></span>
                      </button>
                      <div id={bodyId} className="sidebar-section-body" role="group" aria-label={section.label}>
                        <div className="sidebar-section-inner">{linkList}</div>
                      </div>
                    </div>
                  );
                })}
              </nav>

              <div className="sidebar-footer">
                <span className="sidebar-footer-text">German University in Cairo</span>
              </div>
            </aside>

            <main className="app-main-content" id="workspace-content" tabIndex={-1}>
              <Outlet />
            </main>
          </div>
        </div>
      </MailProvider>
    </NotificationProvider>
  );
}
