import { Navigate, Route, Routes } from 'react-router-dom';
import AppShell from '../components/layout/AppShell';
import PlaceholderPage from '../components/common/PlaceholderPage';
import Dashboard from '../pages/Dashboard';
import LoginPage from '../pages/LoginPage';
import NotificationsPage from '../pages/NotificationsPage';
import MailsPage from '../pages/MailsPage';
import ProfilePage from '../pages/ProfilePage';
import CataloguePage from '../pages/CataloguePage';
import CreateCourseOffering from '../pages/Catalogue/CreateCourseOffering';
import CreateStudentTemplatePage from '../pages/catalogue/CreateStudentTemplatePage';
import AssignStudentsPage from '../pages/catalogue/AssignStudentsPage';
import EditStudentTemplatePage from '../pages/catalogue/EditStudentTemplatePage';
import TemplatesListPage from '../pages/catalogue/TemplatesListPage';
import { NotFound, page } from '../pages/PageCatalog';
import StudentsPage from '../pages/StudentsPage';
import AdvisorStudents from '../pages/AdvisorStudents';
import AdvisorStudentDetails from '../pages/AdvisorStudentDetails';
import CourseImportPage from '../pages/CourseImportPage';
import AddAdvisor from '../pages/AddAdvisor';
import RemoveAdvisor from '../pages/RemoveAdvisor';
import AssignAdvisor from '../pages/AssignAdvisor';
import ViewAdvisorFailedUnattendedCourses from '../pages/view_advisor_failed_unattended_courses';
import ViewAdvisorWalletBalTrans from '../pages/view_advisor_wallet_bal_trans';
import AdvisingPreferencesPage, { SchedulePreferencesPage } from '../pages/view_advisor_schedule_page';
import AcademicHistoryPage from '../pages/AcademicHistory';
import TranscriptPage from '../pages/TranscriptPage';
import CourseDetails from '../pages/CourseDetails';
import SwapGroups from '../pages/SwapGroups';
import ProcessedSchedule from '../pages/ProcessedSchedule';
import SchedulesTab from '../pages/SchedulesTab';
import ProtectedRoute from './ProtectedRoute';
import RoleRoute from './RoleRoute';
import { ROLES } from '../constants/roles';

const Placeholder = (title, description) => () => (
  <PlaceholderPage title={title} description={description} />
);

const Schedules = Placeholder('Schedules', 'Weekly schedules, registered courses, standard groups, and exports.');
const Requests = Placeholder('Requests', 'Swaps, slot changes, mandatory-course removals, and extra-hours requests.');
const Finance = Placeholder('Finance', 'Tuition fee schedules, payment records, and financial standing.');
const Graduation = Placeholder('Graduation Planning', 'Graduation plans and exit-exam requests.');
const Settings = Placeholder('Settings', 'Account and system settings.');

export default function AppRoutes() {
  const Login = page('Login'); const Dashboard = page('Dashboard'); const Students = page('Students'); const Catalogue = page('Catalogue'); const Schedules = page('Schedules'); const Advising = page('Advising'); const Requests = page('Requests'); const Finance = page('Finance'); const Graduation = page('Graduation'); const Settings = page('Settings');
  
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
          <Route path="/notifications" element={<NotificationsPage />} />
          <Route path="/mails" element={<MailsPage />} />

          {/* Requirements 33, 34, 49: student schedule pages */}
          <Route path="/my-courses" element={<CourseDetails />} />
          <Route path="/swap-groups" element={<SwapGroups />} />
          <Route path="/my-schedule" element={<ProcessedSchedule />} />

          {/* Requirements 54, 55, 56: academic history and transcript, any logged-in user */}
          <Route path="/academic-history" element={<AcademicHistoryPage />} />
          <Route path="/academic-history/:studentId" element={<AcademicHistoryPage />} />
          <Route path="/transcript" element={<TranscriptPage />} />
          <Route path="/transcript/:studentId" element={<TranscriptPage />} />

          <Route path="/catalogue/*" element={<CataloguePage />} />
          <Route path="/students/*" element={<StudentsPage />} />
          <Route path="/advising/preferences" element={<SchedulePreferencesPage />} />
          <Route path="/advising/*" element={<AdvisingPreferencesPage />} />
          <Route path="/schedules/*" element={<SchedulesTab />} />
          <Route path="/requests/*" element={<Requests />} />
          <Route path="/finance/*" element={<Finance />} />
          <Route path="/graduation/*" element={<Graduation />} />
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/settings" element={<Settings />} />

          <Route element={<RoleRoute allowedRoles={[ROLES.ADMINISTRATOR]} />}>
            <Route path="/catalogue/offerings/new" element={<CreateCourseOffering />} />
            <Route path="/admin/courses/import" element={<CourseImportPage />} />
          </Route>

          <Route element={<RoleRoute allowedRoles={[ROLES.ADVISOR]} />}>
            <Route path="/advisor/students" element={<AdvisorStudents />} />
            <Route path="/advisor/students/:studentId" element={<AdvisorStudentDetails />} />
          </Route>

          <Route element={<RoleRoute allowedRoles={[ROLES.COORDINATOR]} />}>
            <Route path="/advisors" element={<AddAdvisor />} />
            <Route path="/advisors/add" element={<AddAdvisor />} />
            <Route path="/add-advisor" element={<AddAdvisor />} />
            <Route path="/advisors/remove" element={<RemoveAdvisor />} />
            <Route path="/remove-advisor" element={<RemoveAdvisor />} />
            <Route path="/advisors/assign" element={<AssignAdvisor />} />
            <Route path="/assign-advisor" element={<AssignAdvisor />} />
            <Route path="/catalogue/templates" element={<TemplatesListPage />} />
            <Route path="/catalogue/templates/new" element={<CreateStudentTemplatePage />} />
            <Route path="/catalogue/templates/:id/edit" element={<EditStudentTemplatePage />} />
            <Route path="/catalogue/templates/:id/students" element={<AssignStudentsPage />} />
          </Route>

          <Route element={<RoleRoute allowedRoles={[ROLES.ADVISOR, ROLES.COORDINATOR]} />}>
            <Route path="/advisors/courses" element={<ViewAdvisorFailedUnattendedCourses />} />
          </Route>

          <Route element={<RoleRoute allowedRoles={[ROLES.ADVISING_STUDENT]} />}>
            <Route path="/wallet" element={<ViewAdvisorWalletBalTrans />} />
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
