import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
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

const ChevronIcon = () => (
  <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <polyline points="6 9 12 15 18 9" />
  </svg>
);

function MailsBadge() {
  const { unreadCount } = useMail();
  return unreadCount > 0
    ? <span className="profile-dropdown-badge" aria-label={`${unreadCount} unread`}>{unreadCount}</span>
    : null;
}

function MailsDot() {
  const { unreadCount } = useMail();
  return unreadCount > 0 ? <span className="topbar-avatar-dot" aria-hidden="true" /> : null;
}

function renderFieldPopup(field, popup) {
  const dialog = field.closest('dialog.modal-overlay[open]');
  return dialog ? createPortal(popup, dialog) : popup;
}

function GlobalSelectDropdown() {
  const { pathname } = useLocation();
  const [menu, setMenu] = useState(null);
  const menuRef = useRef(null);

  useEffect(() => {
    setMenu(null);
  }, [pathname]);

  useEffect(() => {
    const handleMouseDown = (event) => {
      if (menuRef.current && menuRef.current.contains(event.target)) {
        return;
      }
      const selectEl = event.target.closest('select');
      if (!selectEl || selectEl.disabled || selectEl.multiple || Number(selectEl.size) > 1) {
        setMenu(null);
        return;
      }
      event.preventDefault();
      setMenu((current) => {
        if (current && current.el === selectEl) return null;
        const rect = selectEl.getBoundingClientRect();
        const options = [...selectEl.options].map((opt, index) => ({
          index,
          value: opt.value,
          label: opt.textContent,
          disabled: opt.disabled,
        }));
        return {
          el: selectEl,
          rect,
          value: selectEl.value,
          options,
        };
      });
    };

    const handleClickCapture = (event) => {
      if (menuRef.current && menuRef.current.contains(event.target)) return;
      const selectEl = event.target.closest('select');
      if (selectEl && !selectEl.disabled && !selectEl.multiple && !(Number(selectEl.size) > 1)) {
        event.preventDefault();
      }
    };

    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && menuRef.current) {
        if (menuRef.current.closest('dialog[open]')) event.preventDefault();
        setMenu(null);
      }
    };

    const handleScrollOrResize = (event) => {
      if (menuRef.current && menuRef.current.contains(event.target)) return;
      setMenu(null);
    };

    document.addEventListener('mousedown', handleMouseDown, true);
    document.addEventListener('click', handleClickCapture, true);
    document.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('resize', handleScrollOrResize);
    window.addEventListener('scroll', handleScrollOrResize, true);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown, true);
      document.removeEventListener('click', handleClickCapture, true);
      document.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('resize', handleScrollOrResize);
      window.removeEventListener('scroll', handleScrollOrResize, true);
    };
  }, []);

  if (!menu) return null;

  const { el, rect, value, options } = menu;
  const maxHeight = Math.max(130, Math.min(230, window.innerHeight - rect.bottom - 12));

  const chooseOption = (opt) => {
    if (opt.disabled) return;
    try {
      el.selectedIndex = opt.index;
      const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value')?.set;
      if (setter) {
        setter.call(el, opt.value);
      } else {
        el.value = opt.value;
      }
      el.dispatchEvent(new Event('change', { bubbles: true }));
    } finally {
      setMenu(null);
    }
  };

  return renderFieldPopup(el, (
    <ul
      ref={menuRef}
      className="global-select-dropdown"
      role="listbox"
      style={{
        top: `${rect.bottom + 4}px`,
        left: `${rect.left}px`,
        minWidth: `${Math.max(rect.width, 140)}px`,
        maxWidth: `${Math.max(rect.width, 320)}px`,
        maxHeight: `${maxHeight}px`,
      }}
    >
      {options.map((opt) => (
        <li key={`${opt.index}-${opt.value}`}>
          <button
            type="button"
            disabled={opt.disabled}
            className={`global-select-option ${value === opt.value ? 'is-selected' : ''}`}
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              chooseOption(opt);
            }}
          >
            {opt.label}
          </button>
        </li>
      ))}
    </ul>
  ));
}

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const DAY_HEADERS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

const pad2 = (n) => String(n).padStart(2, '0');
const toIsoDate = (y, m, d) => `${y}-${pad2(m + 1)}-${pad2(d)}`;

function GlobalDateDropdown() {
  const { pathname } = useLocation();
  const [picker, setPicker] = useState(null);
  const pickerRef = useRef(null);

  useEffect(() => {
    setPicker(null);
  }, [pathname]);

  useEffect(() => {
    const parseInitialMonth = (val) => {
      if (/^\d{4}-\d{2}-\d{2}$/.test(val || '')) {
        const [y, m] = val.split('-').map(Number);
        return { year: y, month: m - 1 };
      }
      const now = new Date();
      return { year: now.getFullYear(), month: now.getMonth() };
    };

    const handleMouseDown = (event) => {
      if (pickerRef.current && pickerRef.current.contains(event.target)) {
        return;
      }
      const dateEl = event.target.closest('input[type="date"]');
      if (!dateEl || dateEl.disabled || dateEl.readOnly) {
        setPicker(null);
        return;
      }
      event.preventDefault();
      setPicker((current) => {
        if (current && current.el === dateEl) return null;
        const rect = dateEl.getBoundingClientRect();
        const { year, month } = parseInitialMonth(dateEl.value);
        return {
          el: dateEl,
          rect,
          value: dateEl.value || '',
          year,
          month,
        };
      });
    };

    const handleClickCapture = (event) => {
      if (pickerRef.current && pickerRef.current.contains(event.target)) return;
      const dateEl = event.target.closest('input[type="date"]');
      if (dateEl && !dateEl.disabled && !dateEl.readOnly) {
        event.preventDefault();
      }
    };

    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && pickerRef.current) {
        if (pickerRef.current.closest('dialog[open]')) event.preventDefault();
        setPicker(null);
      }
    };

    const handleScrollOrResize = (event) => {
      if (pickerRef.current && pickerRef.current.contains(event.target)) return;
      setPicker(null);
    };

    document.addEventListener('mousedown', handleMouseDown, true);
    document.addEventListener('click', handleClickCapture, true);
    document.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('resize', handleScrollOrResize);
    window.addEventListener('scroll', handleScrollOrResize, true);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown, true);
      document.removeEventListener('click', handleClickCapture, true);
      document.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('resize', handleScrollOrResize);
      window.removeEventListener('scroll', handleScrollOrResize, true);
    };
  }, []);

  if (!picker) return null;

  const { el, rect, value, year, month } = picker;
  const firstWeekday = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells = [];
  for (let i = 0; i < firstWeekday; i += 1) cells.push(null);
  for (let d = 1; d <= daysInMonth; d += 1) cells.push(d);

  const applyDate = (nextIso) => {
    try {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
      if (setter) {
        setter.call(el, nextIso);
      } else {
        el.value = nextIso;
      }
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    } finally {
      setPicker(null);
    }
  };

  const shiftMonth = (delta) => {
    setPicker((current) => {
      if (!current) return null;
      const next = new Date(current.year, current.month + delta, 1);
      return { ...current, year: next.getFullYear(), month: next.getMonth() };
    });
  };

  const leftPos = Math.min(rect.left, Math.max(8, window.innerWidth - 264));

  return renderFieldPopup(el, (
    <div
      ref={pickerRef}
      className="global-date-dropdown"
      role="dialog"
      aria-label="Choose date"
      style={{
        top: `${rect.bottom + 4}px`,
        left: `${leftPos}px`,
      }}
    >
      <div className="global-date-header">
        <button type="button" className="global-date-nav" onClick={() => shiftMonth(-1)} aria-label="Previous month">
          ‹
        </button>
        <strong className="global-date-title">{MONTH_NAMES[month]} {year}</strong>
        <button type="button" className="global-date-nav" onClick={() => shiftMonth(1)} aria-label="Next month">
          ›
        </button>
      </div>

      <div className="global-date-weekdays">
        {DAY_HEADERS.map((d) => (
          <span key={d}>{d}</span>
        ))}
      </div>

      <div className="global-date-grid">
        {cells.map((day, idx) => {
          if (!day) return <span key={`empty-${idx}`} className="global-date-empty" />;
          const iso = toIsoDate(year, month, day);
          const selected = value === iso;
          return (
            <button
              key={iso}
              type="button"
              className={`global-date-day ${selected ? 'is-selected' : ''}`}
              onClick={() => applyDate(iso)}
            >
              {day}
            </button>
          );
        })}
      </div>

      <div className="global-date-footer">
        <button type="button" className="global-date-action" onClick={() => applyDate('')}>
          Clear
        </button>
        <button
          type="button"
          className="global-date-action is-today"
          onClick={() => {
            const now = new Date();
            applyDate(toIsoDate(now.getFullYear(), now.getMonth(), now.getDate()));
          }}
        >
          Today
        </button>
      </div>
    </div>
  ));
}

export default function AppShell() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const onDashboard = pathname.replace(/\/+$/, '') === '/dashboard';
  const role = user?.role?.toLowerCase();
  const roleLabel = distinctRoleLabel(user?.fullName, role);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isDesktopSidebarCollapsed, setIsDesktopSidebarCollapsed] = useState(() =>
    localStorage.getItem('nazamly-sidebar-collapsed') !== 'false'
  );
  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false);
  const [collapsedSections, setCollapsedSections] = useState(() => Object.fromEntries(
    getNavigationSections(role)
      .filter((section) => section.label)
      .map((section) => [section.id, true]),
  ));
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
      if (e.target.closest?.('dialog.modal-overlay[open]')) return;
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

  const toggleSidebar = () => {
    if (compact) {
      setIsSidebarOpen((current) => !current);
      return;
    }

    setIsDesktopSidebarCollapsed((current) => {
      const next = !current;
      localStorage.setItem('nazamly-sidebar-collapsed', String(next));
      return next;
    });
  };

  return (
    <NotificationProvider>
      <MailProvider>
        <div className={`app-shell${isDesktopSidebarCollapsed && !compact ? ' is-sidebar-collapsed' : ''}`}>
          <a className="shell-skip" href="#workspace-content">Skip to content</a>
          {/* Topbar: University Branding on Left, Notifications & Profile as Top-Right Icons */}
          <header className="app-topbar">
            <div className="topbar-left">
              <button
                type="button"
                className="sidebar-toggle-btn"
                ref={sidebarToggleRef}
                aria-controls="workspace-sidebar"
                aria-label={compact ? (isSidebarOpen ? 'Close sidebar menu' : 'Open sidebar menu') : (isDesktopSidebarCollapsed ? 'Open sidebar' : 'Close sidebar')}
                aria-expanded={compact ? isSidebarOpen : !isDesktopSidebarCollapsed}
                onClick={toggleSidebar}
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

            {/* Top-Right Icons: Mails, Notifications & Profile Dropdown (LinkedIn Pattern) */}
            <div className="topbar-right">
              <div className="topbar-action-item">
                <Link
                  to="/mails"
                  className="notification-bell-btn"
                  aria-label="Open Mails Inbox"
                  title="Mails Inbox"
                  style={{ position: 'relative', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', textDecoration: 'none' }}
                >
                  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <rect x="2" y="4" width="20" height="16" rx="2" />
                    <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
                  </svg>
                  <MailsBadge />
                </Link>
              </div>
              {!onDashboard && (
                <div className="topbar-action-item">
                  <NotificationBell />
                </div>
              )}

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
                      <MailsDot />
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
                        <Link
                          to="/mails"
                          className="profile-dropdown-item"
                          onClick={() => setIsProfileMenuOpen(false)}
                        >
                          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <rect x="2" y="4" width="20" height="16" rx="2" /><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
                          </svg>
                          <span>Mails Inbox</span>
                          <MailsBadge />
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
              id="workspace-sidebar"
              inert={compact && !isSidebarOpen ? '' : undefined}
              aria-label="Sidebar navigation"
            >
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
                        title={link.label}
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
          <GlobalSelectDropdown />
          <GlobalDateDropdown />
        </div>
      </MailProvider>
    </NotificationProvider>
  );
}
