import { Navigate, Route, Routes } from 'react-router-dom';
import AppShell from '../components/layout/AppShell';
import ProtectedRoute from './ProtectedRoute';
import PlaceholderPage from '../components/common/PlaceholderPage';

// Auth & Profile
import LoginPage from '../pages/LoginPage';
import ProfilePage from '../pages/ProfilePage';

// Notifications
import NotificationsPage from '../pages/NotificationsPage';

// Curriculum Management (Req 16–21)
import CataloguePage from '../pages/CataloguePage';

// Students
import StudentsPage from '../pages/StudentsPage';

// Advisor management pages
import AddAdvisor from '../pages/AddAdvisor';
import RemoveAdvisor from '../pages/RemoveAdvisor';
import AdvisingStudentDashboard from '../components/students/AdvisingStudentDashboard';

export default function AppRoutes() {
  const Login = page('Login');
  const Schedules = page('Schedules');
  const Advising = page('Advising');
  const Requests = page('Requests');
  const Finance = page('Finance');
  const Graduation = page('Graduation');
  const Settings = page('Settings');

  return (
    <Routes>
      {/* Public */}
      <Route path="/login" element={<LoginPage />} />
      <Route path="/" element={<Navigate to="/notifications" replace />} />

      {/* Protected — all wrapped in AppShell */}
      <Route element={<ProtectedRoute />}>
        <Route element={<AppShell />}>
          <Route path="/dashboard" element={<AdvisingStudentDashboard />} />
          <Route path="/profile" element={<AdvisingStudentDashboard />} />
          <Route element={<RoleRoute />}>
            <Route path="/" element={<CataloguePage />} />
            <Route path="/catalogue/*" element={<CataloguePage />} />
            <Route path="/students/*" element={<Students />} />
            <Route path="/schedules/*" element={<Schedules />} />
            <Route path="/advising/*" element={<Advising />} />
            <Route path="/requests/*" element={<Requests />} />
            <Route path="/finance/*" element={<Finance />} />
            <Route path="/graduation/*" element={<Graduation />} />
            <Route path="/settings/*" element={<Settings />} />
            <Route path="/advisors" element={<AddAdvisor />} />
            <Route path="/advisors/add" element={<AddAdvisor />} />
            <Route path="/add-advisor" element={<AddAdvisor />} />
            <Route path="/advisors/remove" element={<RemoveAdvisor />} />
            <Route path="/remove-advisor" element={<RemoveAdvisor />} />
          </Route>
        </Route>
      </Route>

      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
