import { Route, Routes } from 'react-router-dom';
import AppShell from '../components/layout/AppShell';
import CataloguePage from '../pages/Catalogue/CataloguePage';
import CreateCourseOffering from '../pages/Catalogue/CreateCourseOffering';
import { NotFound, page } from '../pages/PageCatalog';
import ProtectedRoute from './ProtectedRoute';
import RoleRoute from './RoleRoute';

export default function AppRoutes() {
  const Login = page('Login');
  const Dashboard = page('Dashboard');
  const Students = page('Students');
  const Schedules = page('Schedules');
  const Advising = page('Advising');
  const Requests = page('Requests');
  const Finance = page('Finance');
  const Graduation = page('Graduation');
  const Settings = page('Settings');

  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route element={<ProtectedRoute />}>
        <Route element={<AppShell />}>
          <Route path="/dashboard" element={<Dashboard />} />
          <Route element={<RoleRoute />}>
            <Route path="/students/*" element={<Students />} />
            <Route path="/catalogue" element={<CataloguePage />} />
            <Route path="/catalogue/offerings/new" element={<CreateCourseOffering />} />
            <Route path="/catalogue/*" element={<CataloguePage />} />
            <Route path="/schedules/*" element={<Schedules />} />
            <Route path="/advising/*" element={<Advising />} />
            <Route path="/requests/*" element={<Requests />} />
            <Route path="/finance/*" element={<Finance />} />
            <Route path="/graduation/*" element={<Graduation />} />
            <Route path="/settings/*" element={<Settings />} />
          </Route>
        </Route>
      </Route>
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
