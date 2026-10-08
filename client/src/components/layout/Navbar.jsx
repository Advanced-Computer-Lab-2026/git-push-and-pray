import { NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { ROLES } from '../../constants/roles';

export default function Navbar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };
  const role = user?.role?.toLowerCase();
  const isAdmin = role === ROLES.ADMINISTRATOR;
  const isAdvisor = role === ROLES.ADVISOR;
  const isStaff = isAdmin || role === ROLES.COORDINATOR || isAdvisor;

  return (
    <header className="app-header">
      <NavLink to="/dashboard" className="brand-logo">
        GUC Schedule
      </NavLink>
      <nav className="app-nav" aria-label="Main">
        <NavLink to="/dashboard" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
          Dashboard
        </NavLink>
        {isAdvisor && (
          <NavLink to="/advisor/students" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
            Advisees
          </NavLink>
        )}
        {isStaff && (
          <NavLink to="/catalogue" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
            Catalogue
          </NavLink>
        )}
        {isAdmin && (
          <NavLink to="/admin/courses/import" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
            Import Courses
          </NavLink>
        )}
      </nav>
      <div className="header-actions">
        {user && <span className="header-user">{user.fullName}</span>}
        <button type="button" className="logout-btn" onClick={handleLogout}>
          Log out
        </button>
      </div>
    </header>
  );
}
