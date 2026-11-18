import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { NotificationProvider } from '../../context/NotificationContext';
import { MailProvider, useMail } from '../../context/MailContext';
import NotificationBell from '../notifications/NotificationBell';
import { ROLES } from '../../constants/roles';
import './AppShell.css';

// Each role only sees the pages it is allowed to use, in the order it uses them.
// `match` lists every path that belongs to a tab; `exclude` lists sub-paths owned by another tab.
const ROLE_LINKS = {
  [ROLES.NORMAL_STUDENT]: [
    { to: '/schedules', label: 'My Schedule' },
    { to: '/my-courses', label: 'Course Details' },
    { to: '/swap-groups', label: 'Swap Groups' },
    { to: '/my-schedule', label: 'Print Schedule' },
  ],
  [ROLES.ADVISING_STUDENT]: [
    { to: '/schedules', label: 'My Schedule' },
    { to: '/my-courses', label: 'Course Details' },
    { to: '/my-schedule', label: 'Print Schedule' },
    { to: '/advising', label: 'Advising' },
    { to: '/preferences', label: 'Preferences' },
    { to: '/my-graduation-plan', label: 'Graduation Plan' },
    { to: '/my-exit-exam-requests', label: 'Exit-Exam Requests' },
    { to: '/academic-history', label: 'Academic History' },
    { to: '/transcript', label: 'Transcript' },
    { to: '/wallet', label: 'My Wallet' },
    { to: '/extra-hours', label: 'Extra Hours' },
  ],
  [ROLES.ADVISOR]: [
    { to: '/advisor/students', label: 'Advisees', match: ['/advisor/students', '/academic-history', '/transcript'] },
    { to: '/schedules', label: 'Schedules' },
    { to: '/advising', label: 'Advising' },
    { to: '/advisors/courses', label: 'Mandatory Courses', match: ['/advisors/courses', '/draft-courses'] },
    { to: '/extra-hours-history', label: 'Extra Hours' },
  ],
  [ROLES.COORDINATOR]: [
    { to: '/students', label: 'Students', match: ['/students', '/academic-history', '/transcript'] },
    { to: '/schedules', label: 'Schedules' },
    { to: '/catalogue', label: 'Catalogue', exclude: ['/catalogue/templates'] },
    { to: '/catalogue/templates', label: 'Schedule Templates' },
    {
      to: '/advisors',
      label: 'Advisor Management',
      match: ['/advisors', '/add-advisor', '/remove-advisor', '/assign-advisor'],
      exclude: ['/advisors/courses'],
    },
    { to: '/advising', label: 'Advising' },
    { to: '/advisors/courses', label: 'Mandatory Courses', match: ['/advisors/courses', '/draft-courses'] },
    { to: '/removal-requests', label: 'Removal Requests' },
    { to: '/graduation-plans', label: 'Graduation Plans' },
    { to: '/schedule-activity-history', label: 'Activity History' },
    { to: '/extra-hours-financial-records', label: 'Extra-Hours Financial Export' },
    { to: '/finance/extra-hours-records', label: 'Extra-Hours Records' },
    { to: '/extra-hours-history', label: 'Extra Hours' },
  ],
  [ROLES.ADMINISTRATOR]: [
    { to: '/students', label: 'Students' },
    { to: '/schedules', label: 'Schedules' },
    { to: '/schedule-activity-history', label: 'Activity History' },
    { to: '/extra-hours-financial-records', label: 'Extra-Hours Financial Export' },
    { to: '/finance/extra-hours-records', label: 'Extra-Hours Records' },
    { to: '/catalogue', label: 'Catalogue & Terms' },
    { to: '/admin/courses/import', label: 'Import Courses' },
  ],
};

const COMMON_START = [{ to: '/dashboard', label: 'Dashboard' }];
const COMMON_END = [
  { to: '/notifications', label: 'Notifications' },
  { to: '/mails', label: 'Mails', isMail: true },
  { to: '/profile', label: 'Profile' },
];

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
  const links = [...COMMON_START, ...(ROLE_LINKS[role] || []), ...COMMON_END];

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
                <span aria-hidden="true">🏛️</span>
                <span>GUC Schedule Portal</span>
              </Link>
            </div>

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
                <span aria-hidden="true">⎋</span>
                <span className="logout-label">Sign Out</span>
              </button>
            </div>

            <nav className="app-nav" aria-label="Main navigation">
              {links.map((link) => {
                const active = isActive(pathname, link);
                return (
                  <Link
                    key={link.to}
                    to={link.to}
                    className={`nav-link${link.isMail ? ' mails-nav-link' : ''}${active ? ' active' : ''}`}
                    aria-current={active ? 'page' : undefined}
                  >
                    <span>{link.label}</span>
                    {link.isMail && <MailsBadge />}
                  </Link>
                );
              })}
            </nav>
          </header>

          <main className="app-main">
            <Outlet />
          </main>
        </div>
      </MailProvider>
    </NotificationProvider>
  );
}
