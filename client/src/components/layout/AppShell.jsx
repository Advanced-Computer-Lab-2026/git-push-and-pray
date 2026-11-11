import { useCallback, useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import Drawer from '@mui/material/Drawer';
import Menu from '@mui/material/Menu';
import MenuItem from '@mui/material/MenuItem';
import Divider from '@mui/material/Divider';
import BottomNavigation from '@mui/material/BottomNavigation';
import BottomNavigationAction from '@mui/material/BottomNavigationAction';
import { useAuth } from '../../context/AuthContext';
import { NotificationProvider } from '../../context/NotificationContext';
import { MailProvider, useMail } from '../../context/MailContext';
import NotificationBell from '../notifications/NotificationBell';
import { ToastProvider } from '../common/Toast';
import Icon from '../common/Icon';
import { ROLES } from '../../constants/roles';
import './AppShell.css';

// Each role only sees the pages it is allowed to use, in the order it uses them.
// `match` lists every path that belongs to an item; `exclude` lists sub-paths owned by another item.
// `group` clusters items in the side navigation.
const ROLE_LINKS = {
  [ROLES.NORMAL_STUDENT]: [
    { to: '/schedules', label: 'My Schedule', group: 'Schedule' },
    { to: '/my-courses', label: 'Course Details', group: 'Schedule' },
    { to: '/swap-groups', label: 'Swap Groups', group: 'Schedule' },
    { to: '/my-schedule', label: 'Print Schedule', group: 'Schedule' },
  ],
  [ROLES.ADVISING_STUDENT]: [
    { to: '/schedules', label: 'My Schedule', group: 'Schedule' },
    { to: '/my-courses', label: 'Course Details', group: 'Schedule' },
    { to: '/my-schedule', label: 'Print Schedule', group: 'Schedule' },
    { to: '/advising', label: 'Advising', group: 'Academics' },
    { to: '/preferences', label: 'Preferences', group: 'Academics' },
    { to: '/academic-history', label: 'Academic History', group: 'Academics' },
    { to: '/transcript', label: 'Transcript', group: 'Academics' },
    { to: '/wallet', label: 'My Wallet', group: 'Academics' },
  ],
  [ROLES.ADVISOR]: [
    { to: '/advisor/students', label: 'Advisees', group: 'Academics', match: ['/advisor/students', '/academic-history', '/transcript'] },
    { to: '/advising', label: 'Advising', group: 'Academics' },
    { to: '/advisors/courses', label: 'Mandatory Courses', group: 'Academics' },
    { to: '/schedules', label: 'Schedules', group: 'Schedule' },
  ],
  [ROLES.COORDINATOR]: [
    { to: '/students', label: 'Students', group: 'Academics', match: ['/students', '/academic-history', '/transcript'] },
    { to: '/advising', label: 'Advising', group: 'Academics' },
    { to: '/advisors/courses', label: 'Mandatory Courses', group: 'Academics' },
    { to: '/schedules', label: 'Schedules', group: 'Schedule' },
    { to: '/catalogue', label: 'Catalogue', group: 'Administration', exclude: ['/catalogue/templates'] },
    { to: '/catalogue/templates', label: 'Schedule Templates', group: 'Administration' },
    {
      to: '/advisors',
      label: 'Advisor Management',
      group: 'Administration',
      match: ['/advisors', '/add-advisor', '/remove-advisor', '/assign-advisor'],
      exclude: ['/advisors/courses'],
    },
  ],
  [ROLES.ADMINISTRATOR]: [
    { to: '/students', label: 'Students', group: 'Academics' },
    { to: '/schedules', label: 'Schedules', group: 'Schedule' },
    { to: '/catalogue', label: 'Catalogue & Terms', group: 'Administration' },
    { to: '/admin/courses/import', label: 'Import Courses', group: 'Administration' },
  ],
};

const COMMON_START = [{ to: '/dashboard', label: 'Dashboard', group: 'Overview' }];
const COMMON_END = [
  { to: '/notifications', label: 'Notifications', group: 'Account' },
  { to: '/mails', label: 'Mails', group: 'Account', isMail: true },
  { to: '/profile', label: 'Profile', group: 'Account' },
];
const GROUP_ORDER = ['Overview', 'Schedule', 'Academics', 'Administration', 'Account'];
const COLLAPSE_KEY = 'guc.sidebarCollapsed';

const within = (pathname, path) => pathname === path || pathname.startsWith(`${path}/`);
const isActive = (pathname, link) =>
  (link.match || [link.to]).some((path) => within(pathname, path)) &&
  !(link.exclude || []).some((path) => within(pathname, path));

const titleCase = (segment) => segment.replace(/[-_]/g, ' ').replace(/\b\w/g, (char) => char.toUpperCase());
const isIdSegment = (segment) => /^[0-9a-f]{24}$/i.test(segment) || /^\d+$/.test(segment);
const isCodeSegment = (segment) => /^\d+-\d+$/.test(segment);
const crumbLabel = (segment) => (isCodeSegment(segment) ? segment : titleCase(segment));

function readCollapsed() {
  try {
    return window.localStorage.getItem(COLLAPSE_KEY) === '1';
  } catch {
    return false;
  }
}

function MailsBadge() {
  const { unreadCount } = useMail();
  return unreadCount > 0 ? (
    <span className="nav-mail-badge" aria-label={`${unreadCount} unread`}>
      {unreadCount}
    </span>
  ) : null;
}

// Short labels for the phone bottom bar (one line each).
const SHORT_LABELS = {
  '/dashboard': 'Home',
  '/schedules': 'Schedule',
  '/my-courses': 'Courses',
  '/advisor/students': 'Advisees',
  '/advising': 'Advising',
  '/students': 'Students',
};

const GROUP_ICONS = { Overview: 'home', Schedule: 'calendar', Academics: 'book', Administration: 'list', Account: 'user' };
const iconFor = (link) => (link.isMail ? 'mail' : GROUP_ICONS[link.group] || 'list');

function SideNav({ groups, pathname, onNavigate }) {
  return (
    <nav className="side-nav" aria-label="Main navigation">
      {groups.map(({ name, items }) => (
        <div className="side-nav-group" key={name}>
          <p className="side-nav-heading" id={`nav-group-${name}`}>{name}</p>
          <ul aria-labelledby={`nav-group-${name}`}>
            {items.map((link) => {
              const active = isActive(pathname, link);
              return (
                <li key={link.to}>
                  <Link
                    to={link.to}
                    className={`nav-link${active ? ' active' : ''}`}
                    aria-current={active ? 'page' : undefined}
                    onClick={onNavigate}
                  >
                    <span>{link.label}</span>
                    {link.isMail && <MailsBadge />}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function Breadcrumbs({ pathname, links }) {
  if (pathname === '/dashboard') return null;
  const segments = pathname.split('/').filter(Boolean);
  const section = links.find((link) => isActive(pathname, link));
  const trail = [{ label: 'Dashboard', to: '/dashboard' }];
  if (section) trail.push({ label: section.label, to: section.to });
  // Extra path segments (e.g. /catalogue/offerings/new) become the trailing crumbs.
  const sectionDepth = section ? section.to.split('/').filter(Boolean).length : 0;
  segments.slice(sectionDepth).forEach((segment, index) => {
    if (isIdSegment(segment)) return;
    trail.push({ label: crumbLabel(decodeURIComponent(segment)), to: `/${segments.slice(0, sectionDepth + index + 1).join('/')}` });
  });
  if (!section && trail.length === 1 && segments.length) {
    trail.push({ label: titleCase(segments[0]), to: `/${segments[0]}` });
  }
  // The same label twice (section equals first segment) adds nothing.
  const crumbs = trail.filter((crumb, index) => index === 0 || crumb.label !== trail[index - 1].label);

  return (
    <nav className="breadcrumbs" aria-label="Breadcrumb">
      <ol>
        {crumbs.map((crumb, index) => {
          const last = index === crumbs.length - 1;
          return (
            <li key={crumb.to}>
              {last ? <span aria-current="page">{crumb.label}</span> : <Link to={crumb.to}>{crumb.label}</Link>}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

function useOnline() {
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));
  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    return () => {
      window.removeEventListener('online', up);
      window.removeEventListener('offline', down);
    };
  }, []);
  return online;
}

function BarIcon({ link }) {
  const { unreadCount } = useMail();
  return (
    <span className="bar-icon">
      <Icon name={iconFor(link)} size={22} />
      {link.isMail && unreadCount > 0 && (
        <span className="nav-mail-badge bar-badge" aria-label={`${unreadCount} unread`}>
          {unreadCount > 99 ? '99+' : unreadCount}
        </span>
      )}
    </span>
  );
}

export default function AppShell() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const online = useOnline();
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [menuAnchor, setMenuAnchor] = useState(null);

  const role = user?.role?.toLowerCase();
  const links = useMemo(() => [...COMMON_START, ...(ROLE_LINKS[role] || []), ...COMMON_END], [role]);
  const groups = useMemo(
    () =>
      GROUP_ORDER.map((name) => ({ name, items: links.filter((link) => link.group === name) })).filter(
        (group) => group.items.length > 0,
      ),
    [links],
  );

  // Phone bottom bar: Home, the role's two main links, Mails; everything else sits behind "More".
  const barLinks = useMemo(() => {
    const mine = (ROLE_LINKS[role] || []).slice(0, 2);
    return [...COMMON_START, ...mine, COMMON_END[1]];
  }, [role]);
  const barValue = barLinks.findIndex((link) => isActive(pathname, link));

  // Default page title from the navigation. This layout effect runs before the page's own effects, so a page
  // that sets a more specific title still wins.
  useLayoutEffect(() => {
    const current = links.find((link) => isActive(pathname, link));
    document.title = current ? `${current.label} · GUC Schedule` : 'GUC Schedule Portal';
  }, [pathname, links]);

  const toggleCollapsed = useCallback(() => {
    setCollapsed((value) => {
      try {
        window.localStorage.setItem(COLLAPSE_KEY, value ? '0' : '1');
      } catch {
        /* storage unavailable: the toggle still works for this session */
      }
      return !value;
    });
  }, []);

  const closeDrawer = () => setDrawerOpen(false);
  const handleLogout = async () => {
    setMenuAnchor(null);
    setDrawerOpen(false);
    await logout();
    navigate('/login', { replace: true });
  };

  const displayName = user?.fullName || user?.email || '';
  const initial = displayName.trim().charAt(0).toUpperCase() || '?';

  return (
    <ToastProvider>
      <NotificationProvider>
        <MailProvider>
          <div className={`app-shell${collapsed ? ' is-collapsed' : ''}`}>
            <a href="#main-content" className="skip-link">Skip to content</a>

            <aside className="app-rail" aria-hidden={collapsed || undefined} inert={collapsed || undefined}>
              <Link to="/dashboard" className="rail-brand">
                <span className="brand-mark" aria-hidden="true">GUC</span>
                <span className="brand-text">Schedule Portal</span>
              </Link>
              <SideNav groups={groups} pathname={pathname} />
            </aside>

            <div className="app-frame">
              <header className="app-header">
                <button
                  type="button"
                  className="topbar-icon-btn topbar-menu-desktop"
                  onClick={toggleCollapsed}
                  aria-label={collapsed ? 'Show navigation' : 'Hide navigation'}
                  aria-expanded={!collapsed}
                >
                  <Icon name="menu" size={22} />
                </button>
                <Link to="/dashboard" className="brand-link">
                  <span className="brand-mark" aria-hidden="true">GUC</span>
                  <span className="brand-text">Schedule Portal</span>
                </Link>

                <div className="user-profile-controls">
                  <NotificationBell />
                  {user && (
                    <>
                      <button
                        type="button"
                        className="profile-btn"
                        onClick={(event) => setMenuAnchor(event.currentTarget)}
                        aria-haspopup="menu"
                        aria-expanded={Boolean(menuAnchor)}
                        aria-label={`Account menu for ${displayName}`}
                      >
                        <span className="profile-avatar" aria-hidden="true">{initial}</span>
                        <span className="profile-text">
                          <span className="user-name-text">{displayName}</span>
                          <span className="user-role-tag">{user.role?.replace('-', ' ')}</span>
                        </span>
                        <Icon name="chevronDown" size={16} className="profile-caret" />
                      </button>
                      <Menu
                        anchorEl={menuAnchor}
                        open={Boolean(menuAnchor)}
                        onClose={() => setMenuAnchor(null)}
                        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
                        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
                      >
                        <MenuItem component={Link} to="/profile" onClick={() => setMenuAnchor(null)}>
                          Profile
                        </MenuItem>
                        <MenuItem component={Link} to="/mails" onClick={() => setMenuAnchor(null)}>
                          Mails
                        </MenuItem>
                        <Divider />
                        <MenuItem onClick={handleLogout}>Sign out</MenuItem>
                      </Menu>
                    </>
                  )}
                </div>
              </header>

              {!online && (
                <div className="offline-banner" role="status">
                  You are offline. Changes may not save until your connection returns.
                </div>
              )}

              <Breadcrumbs pathname={pathname} links={links} />
              <main className="app-main" id="main-content" tabIndex={-1}>
                <Outlet />
              </main>
            </div>

            <nav className="bottom-bar" aria-label="Quick navigation">
              <BottomNavigation showLabels value={barValue >= 0 ? barValue : false}>
                {barLinks.map((link, index) => (
                  <BottomNavigationAction
                    key={link.to}
                    component={Link}
                    to={link.to}
                    value={index}
                    label={SHORT_LABELS[link.to] || link.label}
                    aria-label={link.label}
                    icon={<BarIcon link={link} />}
                  />
                ))}
                <BottomNavigationAction
                  label="More"
                  value="more"
                  aria-label="More navigation"
                  aria-expanded={drawerOpen}
                  icon={<Icon name="menu" size={22} />}
                  onClick={() => setDrawerOpen(true)}
                />
              </BottomNavigation>
            </nav>

            <Drawer
              anchor="left"
              open={drawerOpen}
              onClose={closeDrawer}
              slotProps={{ paper: { sx: { width: 'min(86vw, 320px)' } } }}
            >
              <div className="drawer-head">
                <span>
                  <span className="brand-mark-ink">GUC</span> Schedule Portal
                </span>
                <button type="button" className="modal-close" onClick={closeDrawer} aria-label="Close navigation">
                  <Icon name="close" />
                </button>
              </div>
              <SideNav groups={groups} pathname={pathname} onNavigate={closeDrawer} />
              <div className="drawer-foot">
                <button type="button" className="btn-secondary" onClick={handleLogout}>
                  Sign out
                </button>
              </div>
            </Drawer>
          </div>
        </MailProvider>
      </NotificationProvider>
    </ToastProvider>
  );
}
