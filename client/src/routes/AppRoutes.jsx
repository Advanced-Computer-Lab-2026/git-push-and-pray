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
import ViewAdvisorFailedUnattendedCourses from '../pages/view_advisor_failed_unattended_courses';
import ViewAdvisorWalletBalTrans from '../pages/view_advisor_wallet_bal_trans';
import AdvisingPreferencesPage from '../pages/view_advisor_schedule_page';

// Placeholder for unimplemented sections
const Placeholder = (title, desc) => () =>
  <PlaceholderPage title={title} description={desc} />;

const Dashboard  = Placeholder('Dashboard',         'Role-aware work summary, notifications, and pending actions.');
const Schedules  = Placeholder('Schedules',          'Weekly schedules, registered courses, standard groups, and exports.');
const Requests   = Placeholder('Requests',           'Swaps, slot changes, mandatory-course removals, and extra-hours requests.');
const Graduation = Placeholder('Graduation Planning','Graduation plans and exit-exam requests.');
const NotFound   = Placeholder('Page not found',     'The requested route does not exist.');

export default function AppRoutes() {
  return (
    <Routes>
      {/* Public */}
      <Route path="/login" element={<LoginPage />} />
      <Route path="/"      element={<Navigate to="/notifications" replace />} />

      {/* Protected — all wrapped in AppShell */}
      <Route element={<ProtectedRoute />}>
        <Route element={<AppShell />}>

          {/* Overview */}
          <Route path="/dashboard"      element={<Dashboard />} />
          <Route path="/notifications"  element={<NotificationsPage />} />

          {/* Curriculum Management (Req 16–21): Terms + Courses + Offerings */}
          <Route path="/catalogue/*"    element={<CataloguePage />} />

          {/* Student Directory (coordinator/advisor) OR Scheduling Preferences (student) */}
          <Route path="/students/*"     element={<StudentsPage />} />

          {/* Advising workspace */}
          <Route path="/advising/*"     element={<AdvisingPreferencesPage />} />

          {/* Advisor management sub-routes */}
          <Route path="/advisors/add"     element={<AddAdvisor />} />
          <Route path="/advisors/remove"  element={<RemoveAdvisor />} />
          <Route path="/advisors/courses" element={<ViewAdvisorFailedUnattendedCourses />} />
          <Route path="/advisors/wallet"  element={<ViewAdvisorWalletBalTrans />} />

          {/* Partially built / pending sections */}
          <Route path="/schedules/*"    element={<Schedules />} />
          <Route path="/requests/*"     element={<Requests />} />
          <Route path="/graduation/*"   element={<Graduation />} />

          {/* Profile & Settings */}
          <Route path="/settings"       element={<ProfilePage />} />

        </Route>
      </Route>

      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
