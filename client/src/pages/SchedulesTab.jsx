import { NavLink, useLocation } from 'react-router-dom';
import { ROLES } from '../constants/roles';
import { useAuth } from '../context/AuthContext';
import RegisteredCoursesPage from './RegisteredCoursesPage';
import WeeklySchedulePage from './WeeklySchedulePage';
import './SchedulesTab.css';

export default function SchedulesTab() {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const role = user?.role?.toLowerCase();
  const isStudent = role === ROLES.NORMAL_STUDENT || role === ROLES.ADVISING_STUDENT;

  if (!isStudent) return <WeeklySchedulePage />;

  const showCourses = pathname.startsWith('/schedules/courses');
  return (
    <>
      <nav className="schedules-tabs" aria-label="Schedule views">
        <NavLink to="/schedules" end className={({ isActive }) => `schedules-tab${isActive ? ' active' : ''}`}>Weekly schedule</NavLink>
        <NavLink to="/schedules/courses" className={({ isActive }) => `schedules-tab${isActive ? ' active' : ''}`}>Registered courses</NavLink>
      </nav>
      {showCourses ? <RegisteredCoursesPage /> : <WeeklySchedulePage />}
    </>
  );
}
