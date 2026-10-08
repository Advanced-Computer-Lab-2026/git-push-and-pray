import { useState, useEffect } from 'react';
import { NavLink } from 'react-router-dom';

export default function Navbar() {
  const [theme, setTheme] = useState(() => {
    return localStorage.getItem('theme') || 'light';
  });

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('theme', theme);
  }, [theme]);

  const toggleTheme = () => {
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  };

  return (
    <header className="app-header">
      <div className="brand-logo">
        <span>🏛 GUC Advising & Schedule</span>
        <span className="brand-badge">ADMIN / SPRINT 1</span>
      </div>

      <nav className="app-nav">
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
        <NavLink to="/admin/courses/import" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
          Import Courses
        </NavLink>
      </nav>

      <div className="header-actions">
        <button
          type="button"
          className="theme-toggle-btn"
          onClick={toggleTheme}
          title="Toggle Light / Dark Mode"
        >
          {theme === 'light' ? '🌙 Dark Mode' : '☀️ Light Mode'}
        </button>
      </div>
    </header>
  );
}
