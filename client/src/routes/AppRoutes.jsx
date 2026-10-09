import { Route, Routes } from 'react-router-dom';
import AppShell from '../components/layout/AppShell';
import { NotFound, page } from '../pages/PageCatalog';
import CataloguePage from '../pages/CataloguePage';
import ProtectedRoute from './ProtectedRoute';
import RoleRoute from './RoleRoute';
import AddAdvisor from '../pages/AddAdvisor';
import RemoveAdvisor from '../pages/RemoveAdvisor';
import AssignAdvisor from '../pages/AssignAdvisor';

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
            <Route path="/advisors/assign" element={<AssignAdvisor />} />
            <Route path="/assign-advisor" element={<AssignAdvisor />} />
          </Route>
        </Route>
      </Route>
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
