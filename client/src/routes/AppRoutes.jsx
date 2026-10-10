import { Navigate, Route, Routes } from 'react-router-dom';
import AppShell from '../components/layout/AppShell';
import PlaceholderPage from '../components/common/PlaceholderPage';
import Dashboard from '../pages/Dashboard';
import LoginPage from '../pages/LoginPage';
import NotificationsPage from '../pages/NotificationsPage';
import ProfilePage from '../pages/ProfilePage';
import CataloguePage from '../pages/CataloguePage';
import CreateCourseOffering from '../pages/Catalogue/CreateCourseOffering';
import StudentsPage from '../pages/StudentsPage';
import AdvisorStudents from '../pages/AdvisorStudents';
import AdvisorStudentDetails from '../pages/AdvisorStudentDetails';
import CourseImportPage from '../pages/CourseImportPage';
import AddAdvisor from '../pages/AddAdvisor';
import RemoveAdvisor from '../pages/RemoveAdvisor';
import AssignAdvisor from '../pages/AssignAdvisor';
import ViewAdvisorFailedUnattendedCourses from '../pages/view_advisor_failed_unattended_courses';
import AcademicHistory from '../pages/AcademicHistory';

import ViewAdvisorWalletBalTrans from '../pages/view_advisor_wallet_bal_trans';
import AdvisingPreferencesPage from '../pages/view_advisor_schedule_page';
import ProtectedRoute from './ProtectedRoute';
import RoleRoute from './RoleRoute';
import { ROLES } from '../constants/roles';

const Placeholder = (title, description) => () => (
  <PlaceholderPage title={title} description={description} />
);


  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      
const Schedules = Placeholder('Schedules', 'Weekly schedules, registered courses, standard groups, and exports.');
const Requests = Placeholder('Requests', 'Swaps, slot changes, mandatory-course removals, and extra-hours requests.');
const Finance = Placeholder('Finance', 'Tuition fee schedules, payment records, and financial standing.');
const Graduation = Placeholder('Graduation Planning', 'Graduation plans and exit-exam requests.');

export default function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route
        path="/unauthorized"
        element={<PlaceholderPage title="Unauthorized" description="You do not have access to this page." />}
      />
      <Route path="/" element={<Navigate to="/dashboard" replace />} />

      <Route element={<ProtectedRoute />}>
        <Route element={<AppShell />}>
          <Route path="/dashboard" element={<Dashboard />} />
          <Route element={<RoleRoute />}>
            <Route path="/catalogue/*" element={<CataloguePage />} />
           
            <Route path="/schedules/*" element={<Schedules />} />
            <Route path="/requests/*" element={<Requests />} />
            <Route path="/finance/*" element={<Finance />} />
            <Route path="/academic-history" element={<AcademicHistory />} />
            <Route path="/graduation/*" element={<Graduation />} />
            <Route path="/settings/*" element={<Settings />} />
            <Route path="/advisors" element={<AddAdvisor />} />
            <Route path="/advisors/add" element={<AddAdvisor />} />
            <Route path="/add-advisor" element={<AddAdvisor />} />
           
          <Route path="/notifications" element={<NotificationsPage />} />
          <Route path="/catalogue/*" element={<CataloguePage />} />
          <Route element={<RoleRoute allowedRoles={[ROLES.ADMINISTRATOR]} />}>
            <Route path="/catalogue/offerings/new" element={<CreateCourseOffering />} />
          </Route>
          <Route path="/students/*" element={<StudentsPage />} />
          <Route path="/advising/*" element={<AdvisingPreferencesPage />} />
          <Route path="/schedules/*" element={<Schedules />} />
          <Route path="/requests/*" element={<Requests />} />
          <Route path="/finance/*" element={<Finance />} />
          <Route path="/graduation/*" element={<Graduation />} />
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/settings" element={<ProfilePage />} />

          <Route element={<RoleRoute allowedRoles={[ROLES.ADVISOR]} />}>
            <Route path="/advisor/students" element={<AdvisorStudents />} />
            <Route path="/advisor/students/:studentId" element={<AdvisorStudentDetails />} />
          </Route>

          <Route element={<RoleRoute allowedRoles={[ROLES.ADMINISTRATOR]} />}>
            <Route path="/admin/courses/import" element={<CourseImportPage />} />
          </Route>

          <Route element={<RoleRoute allowedRoles={[ROLES.COORDINATOR]} />}>
            <Route path="/advisors" element={<AddAdvisor />} />
            <Route path="/advisors/add" element={<AddAdvisor />} />
            <Route path="/add-advisor" element={<AddAdvisor />} />
            <Route path="/advisors/remove" element={<RemoveAdvisor />} />
            <Route path="/remove-advisor" element={<RemoveAdvisor />} />
            <Route path="/advisors/assign" element={<AssignAdvisor />} />
            <Route path="/assign-advisor" element={<AssignAdvisor />} />
          </Route>

          <Route element={<RoleRoute allowedRoles={[ROLES.ADVISOR, ROLES.COORDINATOR]} />}>
            <Route path="/advisors/courses" element={<ViewAdvisorFailedUnattendedCourses />} />
          </Route>

          <Route element={<RoleRoute allowedRoles={[ROLES.ADVISING_STUDENT]} />}>
            <Route path="/advisors/wallet" element={<ViewAdvisorWalletBalTrans />} />
          </Route>
        </Route>
      </Route>

      <Route
        path="*"
        element={<PlaceholderPage title="Page not found" description="The requested route does not exist." />}
      />
    </Routes>
  );
}
