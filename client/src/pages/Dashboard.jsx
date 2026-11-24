import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useNotifications } from '../context/NotificationContext';
import { useMail } from '../context/MailContext';
import { getDashboardLinks } from '../components/layout/navigation';
import { getNavLinkIcon } from '../components/layout/navIcons';
import { ROLES } from '../constants/roles';
import AdvisingDeadlineBanner from '../components/AdvisingDeadlineBanner';
import DashboardScene from '../components/dashboard/DashboardScene';
import { formatDuration, sessionKey, timeAgo, toMinutes } from '../components/dashboard/time';
import { getMyWeeklySchedule } from '../services/weeklyScheduleService';
import './Dashboard.css';

// One scene and one line of purpose per role.
const ROLE_THEMES = {
  [ROLES.NORMAL_STUDENT]: { scene: 'day', purpose: 'Your timetable, course details and group swaps, all in one place.' },
  [ROLES.ADVISING_STUDENT]: { scene: 'day', purpose: 'Your schedule, advising and academic records, all in one place.' },
  [ROLES.ADVISOR]: { scene: 'constellation', purpose: 'Your advisees, their schedules and their requests, at a glance.' },
  [ROLES.COORDINATOR]: { scene: 'radar', purpose: 'Every schedule, request and approval across the term, in view.' },
  [ROLES.ADMINISTRATOR]: { scene: 'pulse', purpose: 'Students, schedules, the catalogue and extra hours across GUC.' },
};

const LINK_DESCRIPTIONS = {
  '/my-courses': 'Rooms, instructors and slots',
  '/swap-groups': 'Groups that fit your courses',
  '/my-schedule': 'Print or save as PDF',
  '/advising': 'Advising status and sessions',
  '/preferences': 'Days and times you prefer',
  '/my-graduation-plan': 'Your path to graduation',
  '/advisor/students': 'Your advising students',
  '/advisors/courses': 'Mandatory course selection',
  '/graduation': 'Plans and exit exams',
  '/extra-hours-history': 'Extra-hours requests',
  '/students': 'Search and manage students',
  '/catalogue': 'Courses, offerings and terms',
  '/catalogue/templates': 'Standard group schedules',
  '/advisors': 'Add, assign and remove advisors',
  '/schedule-activity-history': 'Processed and reopened schedules',
  '/extra-hours-hub': 'Requests and payments',
  '/admin/courses/import': 'Bulk-add courses from CSV',
  '/notifications': 'Updates waiting for you',
};

const describeLink = (to, isStudent) => {
  if (to === '/schedules') return isStudent ? 'Your week, day by day' : "Look up any student's week";
  return LINK_DESCRIPTIONS[to] || 'Open this section';
};

const greetingFor = (date) => {
  const hour = date.getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
};

// "Dr. Hana Fahmy" -> "Dr. Hana", "Seif Ashraf" -> "Seif"
const shortName = (fullName) => {
  const parts = String(fullName || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '';
  return parts[0].endsWith('.') && parts[1] ? `${parts[0]} ${parts[1]}` : parts[0];
};

const ArrowIcon = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M5 12h14" />
    <path d="m13 6 6 6-6 6" />
  </svg>
);

const BellIcon = () => (
  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
    <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
  </svg>
);

const MailIcon = () => (
  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="2.5" y="4.5" width="19" height="15" rx="2.5" />
    <path d="m3 7 7.94 5.3a1.9 1.9 0 0 0 2.12 0L21 7" />
  </svg>
);

const GaugeIcon = () => (
  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M3.5 17a9 9 0 1 1 17 0" />
    <path d="m12 13 4-5" />
    <circle cx="12" cy="13" r="1.5" />
  </svg>
);

const ShieldIcon = () => (
  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 3 4.5 6v5.5c0 4.6 3.2 8.4 7.5 9.5 4.3-1.1 7.5-4.9 7.5-9.5V6L12 3Z" />
    <path d="m8.8 12 2.2 2.2 4.2-4.4" />
  </svg>
);

// Ticks once a minute so the greeting, the sun and the countdown stay current.
function useMinuteClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

/* ----------------------------------------------------- Today (students) */
function TodayPanel({ state, sessions, now, activeKey, onActiveChange }) {
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const sorted = [...sessions].sort((a, b) => (toMinutes(a.startTime) ?? 0) - (toMinutes(b.startTime) ?? 0));
  const current = sorted.find((s) => toMinutes(s.startTime) <= nowMinutes && nowMinutes < toMinutes(s.endTime));
  const next = sorted.find((s) => toMinutes(s.startTime) > nowMinutes);

  return (
    <section className="dash-panel" aria-labelledby="dash-today-title">
      <header className="dash-panel-head">
        <div>
          <p className="dash-kicker">{now.toLocaleDateString('en-GB', { weekday: 'long' })}</p>
          <h2 id="dash-today-title">Today</h2>
        </div>
        <Link to="/schedules" className="dash-panel-link">Full week <ArrowIcon /></Link>
      </header>

      {state === 'loading' && (
        <div className="dash-skeleton-list" aria-hidden="true">
          <span /><span /><span />
        </div>
      )}
      {state === 'loading' && <p className="dash-sr" role="status">Loading today&apos;s classes…</p>}

      {state === 'error' && <p className="dash-empty">Today&apos;s classes could not be loaded. Open the full week to try again.</p>}

      {state === 'none' && (
        <p className="dash-empty">Your schedule appears here once it is ready.</p>
      )}

      {state === 'ready' && sorted.length === 0 && (
        <div className="dash-empty dash-empty-free">
          <strong>No classes today</strong>
          <span>Enjoy the day off.</span>
        </div>
      )}

      {state === 'ready' && sorted.length > 0 && (
        <>
          <p className="dash-today-status">
            {current && <><span className="dash-live-dot" aria-hidden="true" />Now: <strong>{current.courseCode}</strong> until {current.endTime}</>}
            {!current && next && <>Next: <strong>{next.courseCode}</strong> in {formatDuration(toMinutes(next.startTime) - nowMinutes)}</>}
            {!current && !next && <>All of today&apos;s classes are done.</>}
          </p>
          <ol className="dash-timeline">
            {sorted.map((session, index) => {
              const isPast = toMinutes(session.endTime) <= nowMinutes;
              const isNow = session === current;
              const key = sessionKey(session);
              return (
                <li
                  key={key}
                  className={`dash-timeline-item is-${String(session.type || 'lecture').toLowerCase()} ${isPast ? 'is-past' : ''} ${isNow ? 'is-now' : ''} ${activeKey === key ? 'is-linked' : ''}`}
                  style={{ '--i': index }}
                  // Hovering a class here lights its segment on the day arc above.
                  onPointerEnter={() => onActiveChange(key)}
                  onPointerLeave={(event) => { if (event.pointerType === 'mouse') onActiveChange(null); }}
                  onClick={() => onActiveChange(activeKey === key ? null : key)}
                >
                  <span className="dash-timeline-time">{session.startTime}<small>{session.endTime}</small></span>
                  <span className="dash-timeline-body">
                    <strong>{session.courseCode}</strong>
                    <span>{session.courseName}</span>
                  </span>
                  <span className="dash-timeline-meta">
                    <span className="dash-type">{session.type}</span>
                    {session.room && <span className="dash-room">{session.room}</span>}
                  </span>
                </li>
              );
            })}
          </ol>
        </>
      )}
    </section>
  );
}

/* --------------------------------------------- Latest updates (staff) */
function UpdatesPanel({ notifications, loading, now }) {
  const latest = notifications.slice(0, 3);
  return (
    <section className="dash-panel" aria-labelledby="dash-updates-title">
      <header className="dash-panel-head">
        <div>
          <p className="dash-kicker">Inbox</p>
          <h2 id="dash-updates-title">Latest updates</h2>
        </div>
        <Link to="/notifications" className="dash-panel-link">All updates <ArrowIcon /></Link>
      </header>

      {loading && (
        <div className="dash-skeleton-list" aria-hidden="true">
          <span /><span /><span />
        </div>
      )}

      {!loading && latest.length === 0 && (
        <div className="dash-empty dash-empty-free">
          <strong>You are all caught up</strong>
          <span>New requests and decisions will appear here.</span>
        </div>
      )}

      {!loading && latest.length > 0 && (
        <ul className="dash-updates">
          {latest.map((item, index) => (
            <li key={item._id} style={{ '--i': index }}>
              <Link to={item.link || '/notifications'} className={`dash-update ${item.isRead ? '' : 'is-unread'}`}>
                <span className="dash-update-dot" aria-hidden="true" />
                <span className="dash-update-body">
                  <strong>{item.title}</strong>
                  <span>{item.message}</span>
                </span>
                <time className="dash-update-time" dateTime={item.createdAt}>{timeAgo(item.createdAt, now.getTime())}</time>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default function Dashboard() {
  const { user } = useAuth();
  const { notifications, unreadCount: unreadNotifications, loading: notificationsLoading } = useNotifications();
  const { unreadCount: unreadMails } = useMail();
  const now = useMinuteClock();

  useEffect(() => {
    document.title = 'Dashboard · KRONO | GUC';
  }, []);

  const role = user?.role?.toLowerCase();
  const isStudent = role === ROLES.NORMAL_STUDENT || role === ROLES.ADVISING_STUDENT;
  const quickLinks = getDashboardLinks(role).slice(0, 4);
  if (role === 'coordinator') quickLinks.push({ to: '/notifications', label: 'Notifications' });
  if (role === 'advisor') quickLinks.push({ to: '/notifications', label: 'Notifications' });
  const roleLabel = user?.role?.replaceAll('-', ' ') || 'User';
  const isAdvisorOrCoordinator = [ROLES.ADVISOR, ROLES.COORDINATOR].includes(role);
  const theme = ROLE_THEMES[role] || { scene: 'pulse', purpose: 'Your KRONO workspace.' };
  const primaryLink = quickLinks[0];

  // Students: today's sessions from their weekly schedule (read-only).
  const [today, setToday] = useState({ state: isStudent ? 'loading' : 'idle', sessions: [] });
  useEffect(() => {
    if (!isStudent) return undefined;
    let active = true;
    getMyWeeklySchedule()
      .then((data) => {
        if (!active) return;
        if (!data?.schedule) {
          setToday({ state: 'none', sessions: [] });
          return;
        }
        const todayName = new Date().toLocaleDateString('en-US', { weekday: 'long' });
        const day = (data.schedule.week || []).find((entry) => entry.day === todayName);
        setToday({ state: 'ready', sessions: day?.sessions || [] });
      })
      .catch(() => {
        if (active) setToday({ state: 'error', sessions: [] });
      });
    return () => {
      active = false;
    };
  }, [isStudent]);

  // The session highlighted on both the day arc and the Today list.
  const [activeSessionKey, setActiveSessionKey] = useState(null);

  const name = shortName(user?.fullName);
  const stats = [
    {
      key: 'notifications',
      to: '/notifications',
      icon: <BellIcon />,
      label: 'Unread notifications',
      value: unreadNotifications,
      caption: unreadNotifications ? 'Waiting for you' : 'All caught up',
      tone: unreadNotifications ? 'is-attention' : '',
    },
    {
      key: 'mail',
      to: '/mails',
      icon: <MailIcon />,
      label: 'Unread mail',
      value: unreadMails,
      caption: unreadMails ? 'In your inbox' : 'Inbox clear',
      tone: unreadMails ? 'is-attention' : '',
    },
    { key: 'ceiling', icon: <GaugeIcon />, label: 'Credit ceiling', value: '34h', caption: 'Standard regulatory cap' },
    { key: 'engine', icon: <ShieldIcon />, label: 'Timetable engine', value: 'Zero conflict', caption: 'Automated slot validation', tone: 'is-good' },
  ];

  return (
    <section className={`page dashboard-page role-${theme.scene}`}>
      {/* Hero: greeting + the role's scene */}
      <header className="dash-hero">
        <div className="dash-hero-glow" aria-hidden="true" />
        <div className="dash-hero-text">
          <div className="dash-hero-chips">
            <span className="dash-chip is-role">{roleLabel}</span>
            <span className="dash-chip is-live"><span className="dash-live-dot" aria-hidden="true" />Term active</span>
          </div>
          <p className="dash-hero-date">{now.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
          <h1>
            {greetingFor(now)}
            {name ? <>, <span className="dash-hero-name">{name}</span></> : ''}
          </h1>
          <p className="dash-hero-lead">{theme.purpose}</p>
          {primaryLink && (
            <Link to={primaryLink.to} className="dash-hero-cta">
              <span>Open {primaryLink.label}</span>
              <ArrowIcon />
            </Link>
          )}
        </div>
        <div className="dash-hero-scene">
          <DashboardScene
            variant={theme.scene}
            sessions={today.sessions}
            now={now}
            activeKey={activeSessionKey}
            onActiveChange={setActiveSessionKey}
          />
        </div>
      </header>

      {/* Four facts: two live, two standing */}
      <div className="dash-stats" aria-label="Workspace summary">
        {stats.map((stat, index) => {
          const content = (
            <>
              <span className="dash-stat-icon" aria-hidden="true">{stat.icon}</span>
              <span className="dash-stat-text">
                <span className="dash-stat-label">{stat.label}</span>
                <span className="dash-stat-value">{stat.value}</span>
                <span className="dash-stat-caption">{stat.caption}</span>
              </span>
            </>
          );
          return stat.to ? (
            <Link key={stat.key} to={stat.to} className={`dash-stat is-link ${stat.tone || ''}`} style={{ '--i': index }}>
              {content}
            </Link>
          ) : (
            <div key={stat.key} className={`dash-stat ${stat.tone || ''}`} style={{ '--i': index }}>
              {content}
            </div>
          );
        })}
      </div>

      <div className="dash-main">
        <section className="dash-quick" aria-labelledby="dashboard-quick-access-title">
          <header className="dash-section-head">
            <div>
              <p className="dash-kicker">Get started</p>
              <h2 id="dashboard-quick-access-title">Quick access</h2>
            </div>
          </header>
          <div className="dash-links">
            {quickLinks.map((link, index) => (
              <Link key={link.to} to={link.to} className="dash-link" style={{ '--i': index }}>
                <span className="dash-link-icon" aria-hidden="true">
                  {getNavLinkIcon(link.to, link.label)}
                  {link.to === '/notifications' && unreadNotifications > 0 && (
                    <span className="dash-link-badge">{unreadNotifications}</span>
                  )}
                </span>
                <span className="dash-link-text">
                  <strong>{link.label}</strong>
                  <span>{describeLink(link.to, isStudent)}</span>
                </span>
                <span className="dash-link-arrow" aria-hidden="true"><ArrowIcon /></span>
              </Link>
            ))}
          </div>
        </section>

        <aside className="dash-side">
          {isStudent
            ? (
              <TodayPanel
                state={today.state}
                sessions={today.sessions}
                now={now}
                activeKey={activeSessionKey}
                onActiveChange={setActiveSessionKey}
              />
            )
            : <UpdatesPanel notifications={notifications} loading={notificationsLoading} now={now} />}
          {isAdvisorOrCoordinator && (
            <div className="dash-deadline">
              <AdvisingDeadlineBanner />
            </div>
          )}
        </aside>
      </div>
    </section>
  );
}
