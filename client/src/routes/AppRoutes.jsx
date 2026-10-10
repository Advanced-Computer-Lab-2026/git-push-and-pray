import { Navigate, Route, Routes } from 'react-router-dom';
import AppShell from '../components/layout/AppShell';
import ProtectedRoute from './ProtectedRoute';
import LoginPage from '../pages/LoginPage';
import NotificationsPage from '../pages/NotificationsPage';
import ProfilePage from '../pages/ProfilePage';
import CataloguePage from '../pages/CataloguePage';
import AddAdvisor from '../pages/AddAdvisor';
import RemoveAdvisor from '../pages/RemoveAdvisor';
import ViewAdvisorFailedUnattendedCourses from '../pages/view_advisor_failed_unattended_courses';
import ViewAdvisorWalletBalTrans from '../pages/view_advisor_wallet_bal_trans';
import StudentSchedulingPreferences from '../pages/StudentSchedulingPreferences';
import AdvisingPreferencesPage from '../pages/view_advisor_schedule_page';
import PlaceholderPage from '../components/common/PlaceholderPage';

const NotFound = () => <PlaceholderPage title="Page not found" description="The requested route does not exist." />;
const Dashboard = () => <PlaceholderPage title="Dashboard" description="Role-aware work summary, notifications, and pending actions." />;
const Schedules = () => <PlaceholderPage title="Schedules" description="Weekly schedules, registered courses, standard groups, and exports." />;
const Requests = () => <PlaceholderPage title="Requests" description="Swaps, slot changes, mandatory-course removals, and extra-hours requests." />;
const Graduation = () => <PlaceholderPage title="Graduation Planning" description="Graduation plans and exit-exam requests." />;

export default function AppRoutes() {
  return (
    <Routes>
      {/* Public */}
      <Route path="/login" element={<LoginPage />} />
      <Route path="/" element={<Navigate to="/notifications" replace />} />

      {/* Protected — wrapped in AppShell */}
      <Route element={<ProtectedRoute />}>
        <Route element={<AppShell />}>
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/notifications" element={<NotificationsPage />} />

          {/* Curriculum Management (Req 16–21) */}
          <Route path="/catalogue/*" element={<CataloguePage />} />

          {/* Student views */}
          <Route path="/students" element={<StudentSchedulingPreferences />} />
          <Route path="/students/scheduling-preferences" element={<StudentSchedulingPreferences />} />

          {/* Advisor management */}
          <Route path="/advisors/add" element={<AddAdvisor />} />
          <Route path="/advisors/remove" element={<RemoveAdvisor />} />
          <Route path="/advisors/courses" element={<ViewAdvisorFailedUnattendedCourses />} />
          <Route path="/advisors/wallet" element={<ViewAdvisorWalletBalTrans />} />
          <Route path="/advising/*" element={<AdvisingPreferencesPage />} />

          {/* Other sections */}
          <Route path="/schedules/*" element={<Schedules />} />
          <Route path="/requests/*" element={<Requests />} />
          <Route path="/graduation/*" element={<Graduation />} />

          {/* Profile & Settings */}
          <Route path="/settings" element={<ProfilePage />} />
        </Route>
      </Route>

      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
