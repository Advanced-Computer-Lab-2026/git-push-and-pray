import { Link } from 'react-router-dom';
import { useEffect, useMemo, useState } from 'react';
import Icon from '../components/common/Icon';
import { LoadingSkeleton } from '../components/common/States';
import { sessionType, toMinutes, todayName } from '../components/schedules/gridLayout';
import { useAuth } from '../context/AuthContext';
import { useMail } from '../context/MailContext';
import { useNotifications } from '../context/NotificationContext';
import { ROLES } from '../constants/roles';
import { getMyWeeklySchedule } from '../services/weeklyScheduleService';
import { formatLongDay, formatRelativeTime, plural } from '../utils/format';
import './Dashboard.css';

// What each role does here, most frequent first. The first entry is the page's primary action.
const TASKS = {
  [ROLES.NORMAL_STUDENT]: [
    { to: '/schedules', label: 'Weekly schedule', text: 'Your lectures, tutorials and labs for the term.' },
    { to: '/my-courses', label: 'Course details', text: 'Rooms, instructors and groups for each registered course.' },
    { to: '/swap-groups', label: 'Swap groups', text: 'Groups whose whole schedule you can move to.' },
    { to: '/my-schedule', label: 'Print schedule', text: 'Print or download your processed schedule as a PDF.' },
  ],
  [ROLES.ADVISING_STUDENT]: [
    { to: '/schedules', label: 'Weekly schedule', text: 'The schedule your advisor prepared for you.' },
    { to: '/preferences', label: 'Scheduling preferences', text: 'Tell your advisor which days, times and groups suit you.' },
    { to: '/advising', label: 'My advisor', text: 'Who your advisor is and how to reach them.' },
    { to: '/transcript', label: 'Transcript', text: 'Results by academic year, with a PDF download.' },
    { to: '/academic-history', label: 'Academic history', text: 'Passed, failed and remaining courses.' },
  ],
  [ROLES.ADVISOR]: [
    { to: '/advisor/students', label: 'Advisees', text: 'Open a student to build, validate and send their draft schedule.' },
    { to: '/advising', label: 'Scheduling preferences', text: 'Look up what a student asked for in a term.' },
    { to: '/advisors/courses', label: 'Mandatory courses', text: 'Failed and unattended courses a student still has to take.' },
    { to: '/schedules', label: 'Schedules', text: 'View any advisee’s weekly schedule.' },
  ],
  [ROLES.COORDINATOR]: [
    { to: '/students', label: 'Student directory', text: 'Find a student, check their workflow status and process schedules.' },
    { to: '/assign-advisor', label: 'Advisor management', text: 'Add or remove advisors and assign them to advising students.' },
    { to: '/catalogue/templates', label: 'Schedule templates', text: 'Standard schedules per major, semester and group.' },
    { to: '/catalogue', label: 'Catalogue', text: 'Courses, academic terms and advising deadlines.' },
    { to: '/advisors/courses', label: 'Mandatory courses', text: 'Failed and unattended courses per student.' },
  ],
  [ROLES.ADMINISTRATOR]: [
    { to: '/admin/courses/import', label: 'Import courses', text: 'Validate a CSV file, then add its courses to the catalogue.' },
    { to: '/catalogue', label: 'Catalogue and terms', text: 'Courses, offerings, academic terms and deadlines.' },
    { to: '/students', label: 'Student directory', text: 'Search students and manage account status.' },
    { to: '/schedules', label: 'Schedules', text: 'View a student’s weekly schedule.' },
  ],
};

const typeLabel = (session) => sessionType(session).replace(/^./, (char) => char.toUpperCase()) || 'Session';

// Students: today's sessions from the schedule they already have access to.
function TodayPanel() {
  const [state, setState] = useState({ status: 'loading', schedule: null });

  useEffect(() => {
    let active = true;
    getMyWeeklySchedule()
      .then((data) => active && setState({ status: 'ready', schedule: data?.schedule || null }))
      .catch(() => active && setState({ status: 'error', schedule: null }));
    return () => {
      active = false;
    };
  }, []);

  const today = todayName();
  const sessions = useMemo(() => {
    const day = state.schedule?.week?.find((entry) => entry.day === today);
    return [...(day?.sessions || [])].sort((a, b) => toMinutes(a.startTime) - toMinutes(b.startTime));
  }, [state.schedule, today]);

  const nowMinutes = new Date().getHours() * 60 + new Date().getMinutes();
  const isNow = (session) => toMinutes(session.startTime) <= nowMinutes && nowMinutes < toMinutes(session.endTime);

  return (
    <section className="dash-section" aria-labelledby="dash-today">
      <div className="dash-section-head">
        <h2 id="dash-today">Today</h2>
        <span className="dash-meta">{formatLongDay()}</span>
      </div>

      {state.status === 'loading' && <LoadingSkeleton lines={3} label="Loading today's classes" />}
      {state.status === 'error' && (
        <p className="dash-note">Today&rsquo;s classes could not be loaded. <Link to="/schedules">Open the weekly schedule</Link>.</p>
      )}
      {state.status === 'ready' && !state.schedule && (
        <p className="dash-note">You do not have a schedule yet. It appears here once it is assigned to you.</p>
      )}
      {state.status === 'ready' && state.schedule && sessions.length === 0 && (
        <p className="dash-note">No classes today.</p>
      )}
      {sessions.length > 0 && (
        <ol className="dash-sessions">
          {sessions.map((session, index) => (
            <li key={`${session.courseCode}-${session.startTime}-${index}`} className={isNow(session) ? 'is-now' : ''}>
              <span className="dash-session-time num">
                {session.startTime}
                <span aria-hidden="true">-</span>
                <span className="visually-hidden"> to </span>
                {session.endTime}
              </span>
              <span className="dash-session-main">
                <strong>{session.courseCode}</strong> {session.courseName}
                <span className="dash-session-sub">
                  {[typeLabel(session), session.room].filter(Boolean).join(', ')}
                </span>
              </span>
              {isNow(session) && <span className="badge badge-info">Now</span>}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function InboxPanel() {
  const { notifications, unreadCount } = useNotifications();
  const { unreadCount: unreadMails } = useMail();
  const latest = notifications.filter((item) => !item.isRead).slice(0, 3);

  return (
    <aside className="dash-aside" aria-labelledby="dash-inbox">
      <div className="dash-section-head">
        <h2 id="dash-inbox">Inbox</h2>
        <Link to="/notifications" className="dash-link">All notifications</Link>
      </div>
      {latest.length === 0 ? (
        <p className="dash-note">No unread notifications.</p>
      ) : (
        <ul className="dash-inbox-list">
          {latest.map((item) => (
            <li key={item._id}>
              <Link to={item.link || '/notifications'}>
                <span className="dash-inbox-title">{item.title}</span>
                <span className="dash-inbox-time">{formatRelativeTime(item.createdAt)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {unreadCount > latest.length && (
        <p className="dash-note">{plural(unreadCount - latest.length, 'more unread notification')}.</p>
      )}
      <Link to="/mails" className="dash-mail-row">
        <Icon name="mail" size={18} />
        <span>{unreadMails > 0 ? plural(unreadMails, 'unread mail') : 'No unread mails'}</span>
        <Icon name="chevronRight" size={16} />
      </Link>
    </aside>
  );
}

export default function Dashboard() {
  const { user } = useAuth();
  const role = user?.role?.toLowerCase();
  const isStudent = role === ROLES.NORMAL_STUDENT || role === ROLES.ADVISING_STUDENT;

  useEffect(() => {
    document.title = 'Dashboard · GUC Schedule';
  }, []);

  const [primary, ...rest] = TASKS[role] || [];
  const firstName = user?.fullName?.trim().split(/\s+/)[0];

  return (
    <section className="page dashboard-page">
      <header className="page-header-container">
        <div className="page-title-group">
          <h1>{firstName ? `Hello, ${firstName}` : 'Dashboard'}</h1>
          <p className="page-subtitle">
            Signed in as <strong>{user?.role?.replace('-', ' ')}</strong>
          </p>
        </div>
        {primary && <Link to={primary.to} className="btn-primary">{isStudent ? 'Open weekly schedule' : primary.label}</Link>}
      </header>

      <div className="dash-grid">
        <div className="dash-main">
          {isStudent && <TodayPanel />}

          {rest.length > 0 && (
            <nav className="dash-section" aria-labelledby="dash-tasks">
              <div className="dash-section-head">
                <h2 id="dash-tasks">{isStudent ? 'More' : 'Your work'}</h2>
              </div>
              <ul className="dash-tasks">
                {(isStudent ? rest : [primary, ...rest]).map((task) => (
                  <li key={task.to}>
                    <Link to={task.to}>
                      <span className="dash-task-text">
                        <span className="dash-task-label">{task.label}</span>
                        <span className="dash-task-desc">{task.text}</span>
                      </span>
                      <Icon name="chevronRight" size={18} />
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          )}
        </div>

        <InboxPanel />
      </div>
    </section>
  );
}
