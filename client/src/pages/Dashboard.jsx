import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { ROLES } from '../constants/roles';
import { getDashboardLinks } from '../components/layout/navigation';
import { getNavLinkIcon } from '../components/layout/navIcons';
import DashboardCalendar from '../components/dashboard/DashboardCalendar';
import DashboardScene from '../components/dashboard/DashboardScene';
import useCalendarData from '../components/dashboard/useCalendarData';
import { dateKey, dayClasses } from '../components/dashboard/calendarDates';
import './Dashboard.css';

const scenes = {
  [ROLES.NORMAL_STUDENT]: 'day',
  [ROLES.ADVISING_STUDENT]: 'day',
  [ROLES.ADVISOR]: 'constellation',
  [ROLES.COORDINATOR]: 'radar',
  [ROLES.ADMINISTRATOR]: 'pulse',
};

const coordinatorActions = [
  { to: '/coordinator/pending-work', label: 'Review pending work' },
  { to: '/removal-requests', label: 'Review course removal requests' },
  { to: '/slot-change-requests', label: 'Review student slot changes' },
  { to: '/graduation-plans', label: 'Review graduation plans' },
];

function Workspace({ user }) {
  const role = user.role.toLowerCase();
  const data = useCalendarData(role);
  const [activeSession, setActiveSession] = useState(null);
  const now = new Date();
  const hour = Number(new Intl.DateTimeFormat('en-GB', {
    hour: 'numeric',
    hourCycle: 'h23',
    timeZone: 'Africa/Cairo',
  }).format(now));
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const [first, second] = (user.fullName || '').trim().split(/\s+/);
  const name = first.endsWith('.') && second ? `${first} ${second}` : first;
  const variant = scenes[role] || 'pulse';
  const dateLabel = now.toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'Africa/Cairo',
  });
  const sessions = dayClasses(dateKey(now), data.schedule, data.scheduleTerm);

  return (
    <section className={`page dashboard-page role-${variant}`}>
      <header className="dash-hero">
        <div className="dash-hero-glow" aria-hidden="true" />
        <div className="dash-hero-text">
          <div className="dash-hero-chips">
            <Link to="/profile" className="dash-chip is-role">Your {role.replaceAll('-', ' ')} profile</Link>
          </div>
          <h1>{greeting}{name && <>, <span className="dash-hero-name">{name}</span></>}</h1>
          <p className="dash-hero-date">
            <time dateTime={dateKey(now)}>{dateLabel}</time>
          </p>
        </div>
        <div className="dash-hero-scene">
          <DashboardScene
            variant={variant}
            now={now}
            sessions={sessions}
            activeKey={activeSession}
            onActiveChange={setActiveSession}
            actions={role === ROLES.COORDINATOR ? coordinatorActions : undefined}
          />
        </div>
      </header>
      <div className="dash-main">
        <nav className="dash-quick" aria-labelledby="dashboard-actions">
          <header className="dash-section-head"><h2 id="dashboard-actions">Quick access</h2></header>
          <div className="dash-links">
            {getDashboardLinks(role).slice(0, 4).map(({ to, label }, index) => (
              <Link key={to} to={to} className="dash-link" style={{ '--i': index }}>
                <span className="dash-link-icon" aria-hidden="true">{getNavLinkIcon(to, label)}</span>
                <span className="dash-link-text"><strong>{label}</strong></span>
              </Link>
            ))}
          </div>
        </nav>
        <aside className="dash-side"><DashboardCalendar role={role} data={data} /></aside>
      </div>
    </section>
  );
}

export default function Dashboard() {
  const { user } = useAuth();
  useEffect(() => { document.title = 'Dashboard · Nazamly'; }, []);
  return user && <Workspace key={user._id || user.id || user.email || user.role} user={user} />;
}
