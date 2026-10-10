import { Route, Routes } from 'react-router-dom';
import AppShell from '../components/layout/AppShell';
import CreateStudentTemplatePage from '../pages/catalogue/CreateStudentTemplatePage';
import AssignStudentsPage from '../pages/catalogue/AssignStudentsPage';
import EditStudentTemplatePage from '../pages/catalogue/EditStudentTemplatePage';
import TemplatesListPage from '../pages/catalogue/TemplatesListPage';
import { NotFound, page } from '../pages/PageCatalog';
import ProtectedRoute from './ProtectedRoute';
import RoleRoute from './RoleRoute';

export default function AppRoutes() {
  const Login = page('Login'); const Dashboard = page('Dashboard'); const Students = page('Students'); const Catalogue = page('Catalogue'); const Schedules = page('Schedules'); const Advising = page('Advising'); const Requests = page('Requests'); const Finance = page('Finance'); const Graduation = page('Graduation'); const Settings = page('Settings');
  return <Routes>
    <Route path="/login" element={<Login />} />
        <Route element={<ProtectedRoute />}><Route element={<AppShell />}><Route path="/dashboard" element={<Dashboard />} /><Route element={<RoleRoute />}><Route path="/students/*" element={<Students />} /><Route path="/catalogue/templates" element={<TemplatesListPage />} /><Route path="/catalogue/templates/new" element={<CreateStudentTemplatePage />} /><Route path="/catalogue/templates/:id/edit" element={<EditStudentTemplatePage />} /><Route path="/catalogue/templates/:id/students" element={<AssignStudentsPage />} /><Route path="/catalogue/*" element={<Catalogue />} /><Route path="/schedules/*" element={<Schedules />} /><Route path="/advising/*" element={<Advising />} /><Route path="/requests/*" element={<Requests />} /><Route path="/finance/*" element={<Finance />} /><Route path="/graduation/*" element={<Graduation />} /><Route path="/settings/*" element={<Settings />} /></Route></Route></Route>
    <Route path="*" element={<NotFound />} />
  </Routes>;
}
