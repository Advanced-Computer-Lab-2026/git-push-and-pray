import { Navigate, Route, Routes } from 'react-router-dom';
import AppShell from '../components/layout/AppShell';
import { NotFound, page } from '../pages/PageCatalog';
import CataloguePage from '../pages/CataloguePage';
import ProtectedRoute from './ProtectedRoute';
import RoleRoute from './RoleRoute';
import AdvisingPreferencesPage, { SchedulePreferencesPage } from '../pages/view_advisor_schedule_page';
import AddAdvisor from '../pages/AddAdvisor';
import ViewAdvisorFailedUnattendedCourses from '../pages/view_advisor_failed_unattended_courses';

export default function AppRoutes() {
  const Login = page('Login'); const Dashboard = page('Dashboard'); const Notifications = page('Notifications'); const Students = page('Students'); const Catalogue = page('Catalogue'); const Schedules = page('Schedules'); const Advising = page('Advising'); const Requests = page('Requests'); const Finance = page('Finance'); const Graduation = page('Graduation'); const Settings = page('Settings');
  return <Routes>
    <Route path="/login" element={<Login />} />
    {/* The app entry point should show the inbox rather than the skeleton's not-found route. */}
    <Route path="/" element={<Navigate to="/notifications" replace />} />
    <Route element={<ProtectedRoute />}><Route element={<AppShell />}><Route path="/dashboard" element={<Dashboard />} /><Route path="/notifications" element={<Notifications />} /><Route element={<RoleRoute />}><Route path="/students/*" element={<Students />} /><Route path="/catalogue/*" element={<Catalogue />} /><Route path="/schedules/*" element={<Schedules />} /><Route path="/advising/*" element={<Advising />} /><Route path="/requests/*" element={<Requests />} /><Route path="/finance/*" element={<Finance />} /><Route path="/graduation/*" element={<Graduation />} /><Route path="/settings/*" element={<Settings />} /></Route></Route></Route>
    <Route path="*" element={<NotFound />} />
  </Routes>;
}
