import { NavLink, useNavigate } from 'react-router-dom';

// Shared header of the three coordinator advisor pages: back button + Add / Remove / Assign tabs.
const TABS = [
  { to: '/add-advisor', label: 'Add Advisor' },
  { to: '/remove-advisor', label: 'Remove Advisor' },
  { to: '/assign-advisor', label: 'Assign Advisor' },
];

export default function AdvisorAdminTabs() {
  const navigate = useNavigate();
  return (
    <div className="advisor-admin-tabs">
      <button type="button" className="btn-ghost" onClick={() => navigate(-1)}>
        ← Back
      </button>
      <nav className="tab-bar" aria-label="Advisor management">
        {TABS.map((tab) => (
          <NavLink key={tab.to} to={tab.to} className={({ isActive }) => `tab-btn${isActive ? ' active' : ''}`}>
            {tab.label}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
