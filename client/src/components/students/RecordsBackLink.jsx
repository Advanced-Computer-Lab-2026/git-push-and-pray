// Reqs 53-55: Back navigation for the academic history and transcript pages.
// Links into these pages pass `state.back = { to, label, state? }`; without it (a typed URL or
// a refresh) staff fall back to their student list, and advising students need none because
// the pages are their own nav tabs.
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { ROLES } from '../../constants/roles';

const FALLBACK = {
  [ROLES.ADVISOR]: { to: '/advisor/students', label: 'Back to advising students' },
  [ROLES.COORDINATOR]: { to: '/students', label: 'Back to Student Directory' },
};

export function useRecordsBack() {
  const location = useLocation();
  const { user } = useAuth();
  return location.state?.back || FALLBACK[user?.role] || null;
}

// The `back` state to pass when linking from the current page to another records page.
export function useBackHere(label) {
  const location = useLocation();
  return { to: `${location.pathname}${location.search}`, label, state: location.state };
}

export default function RecordsBackLink() {
  const back = useRecordsBack();
  if (!back) return null;
  return (
    <Link to={back.to} state={back.state} className="records-back-link">
      ← {back.label}
    </Link>
  );
}
