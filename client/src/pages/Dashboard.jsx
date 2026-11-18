import { useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { Link } from 'react-router-dom';
import { getDashboardLinks } from '../components/layout/navigation';
import './Dashboard.css';

export default function Dashboard() {
  const { user } = useAuth();

  useEffect(() => {
    document.title = 'Dashboard · GUC Schedule';
  }, []);

  const quickLinks = getDashboardLinks(user?.role?.toLowerCase()).slice(0, 4);
  const roleLabel = user?.role?.replaceAll('-', ' ') || 'User';

  return (
    <section className="page dashboard-page">
      <header className="dashboard-welcome">
        <p className="eyebrow">Your workspace</p>
        <h1>Welcome{user?.fullName ? `, ${user.fullName}` : ''}</h1>
        <p className="dashboard-lead">
          Your {roleLabel} workspace is ready. Use the sidebar to navigate your available tools and pages.
        </p>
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
              <span className="dashboard-card-mark" aria-hidden="true">
                {link.label.charAt(0)}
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
    </section>
  );
}
