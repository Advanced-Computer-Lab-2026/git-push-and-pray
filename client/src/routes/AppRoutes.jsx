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
import StudentsPage from '../pages/StudentsPage';
import AdvisingTab from '../pages/AdvisingTab';
import StudentSchedulingPreferences from '../pages/StudentSchedulingPreferences';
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
import GraduationPlansPage from '../pages/GraduationPlansPage';
import GraduationPlanBuilder from '../pages/GraduationPlanBuilder';
import CoordinatorExitExams from '../pages/CoordinatorExitExams';
import ProtectedRoute from './ProtectedRoute';
import RoleRoute from './RoleRoute';
import { ROLES } from '../constants/roles';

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
          <Route path="/notifications" element={<NotificationsPage />} />
          <Route path="/mails" element={<MailsPage />} />

          {/* Requirements 33, 49: student schedule pages */}
          <Route element={<RoleRoute allowedRoles={[ROLES.NORMAL_STUDENT, ROLES.ADVISING_STUDENT]} />}>
            <Route path="/my-courses" element={<CourseDetails />} />
            <Route path="/my-schedule" element={<ProcessedSchedule />} />
          </Route>

          {/* Requirement 34: whole-schedule swap groups (normal students) */}
          <Route element={<RoleRoute allowedRoles={[ROLES.NORMAL_STUDENT]} />}>
            <Route path="/swap-groups" element={<SwapGroups />} />
          </Route>

          {/* Requirements 54, 55, 56: advising students (own records), advisors and coordinators */}
          <Route element={<RoleRoute allowedRoles={[ROLES.ADVISING_STUDENT, ROLES.ADVISOR, ROLES.COORDINATOR]} />}>
            <Route path="/academic-history" element={<AcademicHistoryPage />} />
            <Route path="/academic-history/:studentId" element={<AcademicHistoryPage />} />
            <Route path="/transcript" element={<TranscriptPage />} />
            <Route path="/transcript/:studentId" element={<TranscriptPage />} />
          </Route>

          {/* Requirement 57: advising students submit scheduling preferences */}
          <Route element={<RoleRoute allowedRoles={[ROLES.ADVISING_STUDENT]} />}>
            <Route path="/preferences" element={<StudentSchedulingPreferences />} />
          </Route>

          {/* Advising tab: Req 58 preference lookup for advisors/coordinators, Req 15 "my advisor" for advising students */}
          <Route element={<RoleRoute allowedRoles={[ROLES.ADVISOR, ROLES.COORDINATOR, ROLES.ADVISING_STUDENT]} />}>
            <Route path="/advising" element={<AdvisingTab />} />
          </Route>
          <Route element={<RoleRoute allowedRoles={[ROLES.ADVISOR, ROLES.COORDINATOR]} />}>
            <Route path="/advising/preferences" element={<SchedulePreferencesPage />} />
          </Route>

          <Route path="/catalogue/*" element={<CataloguePage />} />
          <Route path="/students/*" element={<StudentsPage />} />
          <Route path="/advising/preferences" element={<SchedulePreferencesPage />} />
          <Route path="/advising/*" element={<AdvisingPreferencesPage />} />
          <Route path="/schedules/*" element={<SchedulesTab />} />
          <Route path="/profile" element={<ProfilePage />} />

          <Route element={<RoleRoute allowedRoles={[ROLES.ADMINISTRATOR]} />}>
            <Route path="/catalogue/offerings/new" element={<CreateCourseOffering />} />
            <Route path="/admin/courses/import" element={<CourseImportPage />} />
          </Route>

          <Route element={<RoleRoute allowedRoles={[ROLES.ADVISOR]} />}>
            <Route path="/advisor/students" element={<AdvisorStudents />} />
            <Route path="/advisor/students/:studentId" element={<AdvisorStudentDetails />} />
            {/* Requirements 103-108: graduation plan builder and exit-exam requests */}
            <Route path="/graduation/new" element={<GraduationPlanBuilder />} />
            <Route path="/graduation/:planId" element={<GraduationPlanBuilder />} />
          </Route>

          <Route element={<RoleRoute allowedRoles={[ROLES.COORDINATOR]} />}>
            <Route path="/advisors" element={<AddAdvisor />} />
            <Route path="/add-advisor" element={<AddAdvisor />} />
            <Route path="/remove-advisor" element={<RemoveAdvisor />} />
            <Route path="/assign-advisor" element={<AssignAdvisor />} />
            <Route path="/catalogue/templates" element={<TemplatesListPage />} />
            <Route path="/catalogue/templates/new" element={<CreateStudentTemplatePage />} />
            <Route path="/catalogue/templates/:id/edit" element={<EditStudentTemplatePage />} />
            <Route path="/catalogue/templates/:id/students" element={<AssignStudentsPage />} />
            {/* Requirement 109: Coordinator approves or rejects exit-exam requests */}
            <Route path="/exit-exams" element={<CoordinatorExitExams />} />
          </Route>

          {/* Requirements 110/111: submitted graduation plans (role-scoped inside the page) */}
          <Route element={<RoleRoute allowedRoles={[ROLES.ADVISOR, ROLES.COORDINATOR]} />}>
            <Route path="/graduation" element={<GraduationPlansPage />} />
          </Route>

          <Route element={<RoleRoute allowedRoles={[ROLES.ADVISOR, ROLES.COORDINATOR]} />}>
            <Route path="/advisors/courses" element={<ViewAdvisorFailedUnattendedCourses />} />
          </Route>

          <Route element={<RoleRoute allowedRoles={[ROLES.ADVISING_STUDENT]} />}>
            <Route path="/wallet" element={<ViewAdvisorWalletBalTrans />} />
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
