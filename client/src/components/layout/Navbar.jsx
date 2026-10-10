import { useEffect, useState } from 'react';
import { NavLink } from 'react-router-dom';

export default function Navbar() {
  const [theme, setTheme] = useState(() => localStorage.getItem('theme') || 'light');

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('theme', theme);
  }, [theme]);

  const toggleTheme = () => {
    setTheme((previous) => (previous === 'light' ? 'dark' : 'light'));
  };

  return (
    <header className="app-header">
      <NavLink to="/dashboard" className="brand-logo">
        GUC Schedule
      </NavLink>
      <nav className="app-nav" aria-label="Main navigation">
        <NavLink to="/dashboard" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
          Dashboard
        </NavLink>
        <NavLink to="/catalogue" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
          Catalogue & Terms
        </NavLink>
        <NavLink to="/students" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
          Students
        </NavLink>
        <NavLink to="/schedules" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
          Schedules
        </NavLink>
        <NavLink to="/advising" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
          Advising
        </NavLink>
      </nav>
      <div className="header-actions">
        <button type="button" className="theme-toggle-btn" onClick={toggleTheme}>
          {theme === 'light' ? 'Dark Mode' : 'Light Mode'}
        </button>
      </div>
    </header>
  );
}
