import { Route, Routes } from 'react-router-dom';
import AppShell from '../components/layout/AppShell';
import { NotFound, page } from '../pages/PageCatalog';
import CataloguePage from '../pages/CataloguePage';
import ProtectedRoute from './ProtectedRoute';
import RoleRoute from './RoleRoute';
import AdvisingPreferencesPage, { SchedulePreferencesPage } from '../pages/view_advisor_schedule_page';
import AddAdvisor from '../pages/AddAdvisor';
import ViewAdvisorFailedUnattendedCourses from '../pages/view_advisor_failed_unattended_courses';

export default function AppRoutes() {
  const Login = page('Login');
  const Dashboard = page('Dashboard');
  const Schedules = page('Schedules');
  const Requests = page('Requests');
  const Finance = page('Finance');
  const Graduation = page('Graduation');
  const Settings = page('Settings');

  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/" element={<StudentSchedulingPreferencesPage />} />
      <Route path="/student-scheduling-preferences" element={<StudentSchedulingPreferencesPage />} />
      <Route path="/students/scheduling-preferences" element={<StudentSchedulingPreferencesPage />} />
      <Route element={<ProtectedRoute />}>
        <Route element={<RoleRoute />}>
          <Route
            path="/students/mandatory-candidates"
            element={<ViewAdvisorFailedUnattendedCourses />}
          />
        </Route>
        <Route element={<AppShell />}>
          <Route path="/dashboard" element={<Dashboard />} />
          <Route element={<RoleRoute />}>
            <Route path="/catalogue/*" element={<CataloguePage />} />
            <Route path="/students/*" element={<StudentDirectory />} />
            <Route path="/schedules/*" element={<Schedules />} />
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
