import { Route, Routes } from 'react-router-dom';
import AppShell from '../components/layout/AppShell';
import { NotFound, page } from '../pages/PageCatalog';
import CataloguePage from '../pages/CataloguePage';
import ProtectedRoute from './ProtectedRoute';
import RoleRoute from './RoleRoute';
import AddAdvisor from '../pages/AddAdvisor';
import StudentDirectory from '../components/students/StudentDirectory';
import RemoveAdvisor from '../pages/RemoveAdvisor';
import ViewAdvisorWalletBalanceTransactions from '../pages/view_advisor_wallet_bal_trans';

export default function AppRoutes() {
  const Login = page('Login');
  const Dashboard = page('Dashboard');
  const Schedules = page('Schedules');
  const Advising = page('Advising');
  const Requests = page('Requests');
  const Finance = page('Finance');
  const Graduation = page('Graduation');
  const Settings = page('Settings');

  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/" element={<AdvisorSchedulingPreferencesPage />} />
      <Route path="/advisor-scheduling-preferences" element={<AdvisorSchedulingPreferencesPage />} />
      <Route path="/advisors/scheduling-preferences" element={<AdvisorSchedulingPreferencesPage />} />
      <Route element={<ProtectedRoute />}>
        <Route path="/wallet" element={<ViewAdvisorWalletBalanceTransactions />} />
        <Route
          path="/view_advisor_wallet_bal_trans"
          element={<ViewAdvisorWalletBalanceTransactions />}
        />
        <Route element={<AppShell />}>
          <Route path="/dashboard" element={<Dashboard />} />
          <Route element={<RoleRoute />}>
            <Route path="/catalogue/*" element={<CataloguePage />} />
            <Route path="/students/*" element={<StudentDirectory />} />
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
