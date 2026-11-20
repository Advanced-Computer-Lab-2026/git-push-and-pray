import { Link } from 'react-router-dom';
import { useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { ROLES } from '../constants/roles';

export default function Dashboard() {
  const { user } = useAuth();

  useEffect(() => {
    document.title = 'Dashboard · GUC Schedule';
  }, []);

  const isAdmin = user?.role?.toLowerCase() === ROLES.ADMINISTRATOR;
  const isCoordinator = user?.role?.toLowerCase() === ROLES.COORDINATOR;

  return (
    <section className="page dashboard-page">
      <p className="eyebrow">Signed in</p>
      <h1>Welcome{user?.fullName ? `, ${user.fullName}` : ''}</h1>
      <p className="dashboard-lead">
        You are logged in as <strong>{user?.role}</strong>. Use the navigation to open the tools available to your role.
      </p>
      {isAdmin && (
        <Link to="/admin/courses/import" className="dashboard-card">
          <span className="dashboard-card-kicker">Administrator</span>
          <strong>Import courses</strong>
          <span>Validate and upsert the course catalogue from a CSV file.</span>
        </Link>
      )}
      {isCoordinator && (
        <>
          <Link to="/removal-requests" className="dashboard-card">
            <span className="dashboard-card-kicker">Coordinator</span>
            <strong>Mandatory-course removal requests</strong>
            <span>Review, search, filter, and approve or reject advisor removal requests.</span>
          </Link>
          <Link to="/schedule-history" className="dashboard-card">
            <span className="dashboard-card-kicker">Coordinator</span>
            <strong>Schedule activity history</strong>
            <span>Review processing and reopening records.</span>
          </Link>
        </>
      )}
      {isAdmin && (
        <Link to="/schedule-history" className="dashboard-card">
          <span className="dashboard-card-kicker">Administrator</span>
          <strong>Schedule activity history</strong>
          <span>Review processing and reopening records.</span>
        </Link>
      )}
    </section>
  );
}
