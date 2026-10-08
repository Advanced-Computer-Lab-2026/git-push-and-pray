import { Route, Routes, Navigate } from 'react-router-dom';
import AppShell from '../components/layout/AppShell';
import { NotFound, page } from '../pages/PageCatalog';
import ProtectedRoute from './ProtectedRoute';
import RoleRoute from './RoleRoute';
import Login from '../pages/Login';
import Dashboard from '../pages/Dashboard';
import AdvisorStudents from '../pages/AdvisorStudents';
import AdvisorStudentDetails from '../pages/AdvisorStudentDetails';
import CourseImportPage from '../pages/CourseImportPage';
import UnauthorizedPage from '../pages/UnauthorizedPage';
import { ROLES } from '../constants/roles';

export default function AppRoutes() {
  const Catalogue = page('Catalogue');
  const Schedules = page('Schedules');
  const Advising = page('Advising');
  const Requests = page('Requests');
  const Finance = page('Finance');
  const Graduation = page('Graduation');
  const Settings = page('Settings');
  const Students = page('Students');

  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/unauthorized" element={<UnauthorizedPage />} />
      <Route element={<ProtectedRoute />}>
        <Route element={<AppShell />}>
          <Route path="/dashboard" element={<Dashboard />} />
          <Route element={<RoleRoute allowedRoles={[ROLES.ADVISOR]} />}>
            <Route path="/advisor/students" element={<AdvisorStudents />} />
            <Route path="/advisor/students/:studentId" element={<AdvisorStudentDetails />} />
          </Route>
          <Route element={<RoleRoute allowedRoles={[ROLES.ADMINISTRATOR, ROLES.COORDINATOR]} />}>
            <Route path="/students/*" element={<Students />} />
          </Route>
          <Route element={<RoleRoute allowedRoles={[ROLES.ADMINISTRATOR]} />}>
            <Route path="/admin/courses/import" element={<CourseImportPage />} />
          </Route>
          <Route element={<RoleRoute allowedRoles={[ROLES.ADMINISTRATOR, ROLES.COORDINATOR, ROLES.ADVISOR]} />}>
            <Route path="/catalogue/*" element={<Catalogue />} />
            <Route path="/schedules/*" element={<Schedules />} />
            <Route path="/advising/*" element={<Advising />} />
            <Route path="/requests/*" element={<Requests />} />
            <Route path="/finance/*" element={<Finance />} />
            <Route path="/graduation/*" element={<Graduation />} />
            <Route path="/settings/*" element={<Settings />} />
          </Route>
        </Route>
      </Route>
      <Route path="/" element={<Navigate to="/dashboard" replace />} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
