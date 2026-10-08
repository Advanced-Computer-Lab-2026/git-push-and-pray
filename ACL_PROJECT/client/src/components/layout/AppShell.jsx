import { Link, Outlet } from 'react-router-dom';

export default function AppShell() {
  return <div className="app-shell"><header><Link to="/dashboard">GUC Schedule Management</Link><nav><Link to="/students">Students</Link><Link to="/schedules">Schedules</Link><Link to="/catalogue">Catalogue</Link><Link to="/advising/preferences">Advising Preferences</Link></nav></header><main><Outlet /></main></div>;
}
