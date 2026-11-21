import { useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { Link } from 'react-router-dom';
import { getDashboardLinks } from '../components/layout/navigation';
import { getNavLinkIcon } from '../components/layout/navIcons';
import './Dashboard.css';
import { ROLES } from '../constants/roles';
import AdvisingDeadlineBanner from '../components/AdvisingDeadlineBanner';

export default function Dashboard() {
  const { user } = useAuth();

  useEffect(() => {
    document.title = 'Dashboard · KRONO | GUC';
  }, []);

  const role = user?.role?.toLowerCase();
  const quickLinks = getDashboardLinks(role).slice(0, 4);
  if (role === 'coordinator') quickLinks.push({ to: '/notifications', label: 'Notifications' });
  if (role === 'advisor') quickLinks.push({ to: '/notifications', label: 'Notifications' });
  const roleLabel = user?.role?.replaceAll('-', ' ') || 'User';
  const isAdvisorOrCoordinator = [ROLES.ADVISOR, ROLES.COORDINATOR].includes(user?.role?.toLowerCase());

  return (
    <section className="page dashboard-page">
      <header className="dashboard-welcome">
        <div className="dashboard-welcome-top">
          <p className="eyebrow">KRONO Academic Engine</p>
          <span className="dashboard-status-live">
            <span className="status-live-dot" aria-hidden="true" />
            <span>Systems Synchronized</span>
          </span>
        </div>
        <h1>{user?.fullName ? `${user.fullName} · Workspace` : `${roleLabel} Workspace`}</h1>
        <p className="dashboard-lead">
          Academic scheduling, degree audit, and advising operating system for the German University in Cairo. Select a module below to proceed.
        </p>

        {/* 4 Academic HUD KPI Cards */}
        <div className="dashboard-hud-grid" aria-label="Academic Operating HUD">
          <div className="hud-metric-card">
            <span className="hud-metric-label">Current Term</span>
            <span className="hud-metric-value">Active</span>
            <span className="hud-metric-caption">Official Term Schedule</span>
          </div>
          <div className="hud-metric-card">
            <span className="hud-metric-label">Credit Ceiling</span>
            <span className="hud-metric-value">34 Hours</span>
            <span className="hud-metric-caption">Standard regulatory cap</span>
          </div>
          <div className="hud-metric-card">
            <span className="hud-metric-label">Timetable Engine</span>
            <span className="hud-metric-value hud-accent-emerald">Zero Conflict</span>
            <span className="hud-metric-caption">Automated slot validation</span>
          </div>
          <div className="hud-metric-card">
            <span className="hud-metric-label">Portal Authority</span>
            <span className="hud-metric-value hud-accent-azure">{roleLabel}</span>
            <span className="hud-metric-caption">Verified session</span>
          </div>
        </div>
      </header>

      <section className="dashboard-section" aria-labelledby="dashboard-quick-access-title">
        <div className="dashboard-section-header">
          <div>
            <p className="eyebrow">Get started</p>
            <h2 id="dashboard-quick-access-title">Quick access</h2>
          </div>
          <span className="dashboard-role-badge">{roleLabel}</span>
        </div>
        <div className="dashboard-links">
          {quickLinks.map((link) => (
            <Link key={link.to} to={link.to} className="dashboard-card">
              <span className="dashboard-card-icon" aria-hidden="true">
                {getNavLinkIcon(link.to, link.label)}
              </span>
              <span className="dashboard-card-content">
                <strong>{link.label}</strong>
                <span>Open this section</span>
              </span>
              <span className="dashboard-card-arrow" aria-hidden="true">→</span>
            </Link>
          ))}
        </div>
      </section>
      {isAdvisorOrCoordinator && <AdvisingDeadlineBanner />}
    </section>
  );
}
