import { createElement, lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import AppShell from '../components/layout/AppShell';
import PlaceholderPage from '../components/common/PlaceholderPage';
import Dashboard from '../pages/Dashboard';
import LoginPage from '../pages/LoginPage';
import NotificationsPage from '../pages/NotificationsPage';
import ProfilePage from '../pages/ProfilePage';
import CataloguePage from '../pages/CataloguePage';
import CreateCourseOffering from '../pages/Catalogue/CreateCourseOffering';
import CreateStudentTemplatePage from '../pages/catalogue/CreateStudentTemplatePage';
import AssignStudentsPage from '../pages/catalogue/AssignStudentsPage';
import EditStudentTemplatePage from '../pages/catalogue/EditStudentTemplatePage';
import TemplatesListPage from '../pages/catalogue/TemplatesListPage';
import StudentsPage, { DirectoryStudentProfile } from '../pages/StudentsPage';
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
import RoadmapPage from '../pages/RoadmapPage';
import SwapGroups from '../pages/SwapGroups';
import SwapRequests from '../pages/SwapRequests';
import SlotChangeRequests from '../pages/SlotChangeRequests';
import StaffSlotChangeRequests from '../pages/StaffSlotChangeRequests';
import ProcessedSchedule from '../pages/ProcessedSchedule';
import WeeklySchedulePage from '../pages/WeeklySchedulePage';
import GraduationPlansPage from '../pages/GraduationPlansPage';
import GraduationPlanBuilder from '../pages/GraduationPlanBuilder';
import CoordinatorExitExams from '../pages/CoordinatorExitExams';
import SlotManagement from '../pages/SlotManagement';
import ScheduleValidation from '../pages/ScheduleValidation';
import ApprovedExtraHoursRequests from '../pages/ApprovedExtraHoursRequests';
import ExtraHoursStatusHistoryPage from '../pages/ExtraHoursStatusHistoryPage';
import CoordinatorExtraHoursFinancialRecordsPage from '../pages/CoordinatorExtraHoursFinancialRecordsPage';
import ExtraHoursRecords from '../pages/ExtraHoursRecords';
import ExtraHoursRecordDetails from '../pages/ExtraHoursRecordDetails';
import AdvisorRequestExtraHours from '../pages/AdvisorRequestExtraHours';
import CoordinatorExtraHoursRequests from '../pages/CoordinatorExtraHoursRequests';
import CoordinatorRemovalRequests from '../pages/CoordinatorRemovalRequests';
import CoordinatorGraduationPlans from '../pages/CoordinatorGraduationPlans';
import ScheduleActivityHistoryPage from '../pages/ScheduleActivityHistoryPage';
import CoordinatorPendingWork from '../pages/CoordinatorPendingWork';
import MyGraduationPlan from '../pages/MyGraduationPlan';
import MyExitExamRequests from '../pages/MyExitExamRequests';
import ScheduleActivityHistory from '../pages/ScheduleActivityHistory';
import ExtraHoursHubPage from '../pages/ExtraHoursHubPage';
import DraftCourseSelection from '../pages/DraftCourseSelection';
import ProtectedRoute from './ProtectedRoute';
import RoleRoute from './RoleRoute';
import { ROLES } from '../constants/roles';
import SlotChangeRequestDetails from '../pages/SlotChangeRequestDetails';
import LoadingState from '../components/common/LoadingState';

// Peer Tutor Program pages are lazy-loaded so they do not grow the main bundle.
const TutorProfilePage = lazy(() => import('../pages/peerTutor/TutorProfilePage'));
const FindTutorPage = lazy(() => import('../pages/peerTutor/FindTutorPage'));
const TutorSessionsPage = lazy(() => import('../pages/peerTutor/SessionsPage'));
const TutorTestsPage = lazy(() => import('../pages/peerTutor/TestsPage'));
const PeerTutorApprovalsPage = lazy(() => import('../pages/peerTutor/AdvisorApprovalsPage'));
const PeerTutorMaterialPage = lazy(() => import('../pages/peerTutor/AdvisorMaterialPage'));
const PeerTutorPairingsPage = lazy(() => import('../pages/peerTutor/AdvisorPairingsPage'));
const PeerTutorPolicyPage = lazy(() => import('../pages/peerTutor/AdminPolicyPage'));
const RiskRadarPage = lazy(() => import('../pages/RiskRadarPage'));
const AutoBuilderPage = lazy(() => import('../pages/AutoBuilderPage'));
const AnalyticsPage = lazy(() => import('../pages/AnalyticsPage'));
const OpportunitiesPage = lazy(() => import('../pages/opportunities/OpportunitiesPage'));
const ManageOpportunitiesPage = lazy(() => import('../pages/opportunities/ManageOpportunitiesPage'));
const lazyPage = (page) => <Suspense fallback={<LoadingState label="Loading page" />}>{createElement(page)}</Suspense>;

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

          {/* Requirements 33, 49: student schedule pages */}
          <Route element={<RoleRoute allowedRoles={[ROLES.NORMAL_STUDENT, ROLES.ADVISING_STUDENT]} />}>
            <Route path="/my-courses" element={<Navigate to="/schedules" replace />} />
            <Route path="/my-schedule" element={<ProcessedSchedule />} />
          </Route>

          {/* Requirement 34: whole-schedule swap groups (normal students) */}
          <Route element={<RoleRoute allowedRoles={[ROLES.NORMAL_STUDENT]} />}>
            <Route path="/swap-groups" element={<SwapGroups />} />
            {/* Requirements 36-39: open swap requests and my swap requests */}
            <Route path="/swap-requests" element={<SwapRequests />} />
          </Route>

          {/* Requirements 54, 55, 56: advising students (own records), advisors and coordinators */}
          <Route element={<RoleRoute allowedRoles={[ROLES.ADVISING_STUDENT, ROLES.ADVISOR, ROLES.COORDINATOR]} />}>
            <Route path="/academic-history" element={<AcademicHistoryPage />} />
            <Route path="/academic-history/:studentId" element={<AcademicHistoryPage />} />
            <Route path="/transcript" element={<TranscriptPage />} />
            <Route path="/transcript/:studentId" element={<TranscriptPage />} />
            <Route path="/roadmap" element={<RoadmapPage />} />
            <Route path="/roadmap/:studentId" element={<RoadmapPage />} />
          </Route>

          {/* Requirements 95, 96, 102: extra-hours status/decision history, withdrawal, and financial reversals */}
          <Route element={<RoleRoute allowedRoles={[ROLES.ADVISING_STUDENT, ROLES.ADVISOR, ROLES.COORDINATOR, ROLES.ADMINISTRATOR]} />}>
            <Route path="/extra-hours-history" element={<ExtraHoursStatusHistoryPage />} />
          </Route>

          <Route element={<RoleRoute allowedRoles={[ROLES.ADVISOR, ROLES.COORDINATOR, ROLES.ADMINISTRATOR]} />}>
            <Route path="/risk-radar" element={lazyPage(RiskRadarPage)} />
          </Route>

          {/* Requirement 57: advising students submit scheduling preferences */}
          <Route element={<RoleRoute allowedRoles={[ROLES.ADVISING_STUDENT]} />}>
            <Route path="/preferences" element={<StudentSchedulingPreferences />} />
            {/* Requirement 114: view the Coordinator-accepted graduation plan */}
            <Route path="/my-graduation-plan" element={<MyGraduationPlan />} />
            {/* Requirement 115: view exit-exam request status and Coordinator response */}
            <Route path="/my-exit-exam-requests" element={<MyExitExamRequests />} />
            {/* Requirements 40-42: slot-change requests on a schedule ready for review */}
            <Route path="/slot-changes" element={<SlotChangeRequests />} />
          </Route>

          {/* Advising tab: Req 58 preference lookup for advisors/coordinators, Req 15 "my advisor" for advising students */}
          <Route element={<RoleRoute allowedRoles={[ROLES.ADVISOR, ROLES.COORDINATOR, ROLES.ADVISING_STUDENT]} />}>
            <Route path="/advising" element={<AdvisingTab />} />
          </Route>
          <Route element={<RoleRoute allowedRoles={[ROLES.ADVISOR, ROLES.COORDINATOR]} />}>
            <Route path="/advising/preferences" element={<SchedulePreferencesPage />} />
            {/* Requirement 43: advising-student slot-change requests */}
            <Route path="/slot-change-requests" element={<StaffSlotChangeRequests />} />
            <Route path="/slot-change-requests/:requestId" element={<SlotChangeRequestDetails />} />
            <Route path="/advising/slot-change-requests/:requestId" element={<SlotChangeRequestDetails />} />
          </Route>

          <Route path="/catalogue/*" element={<CataloguePage />} />
          <Route path="/students/*" element={<StudentsPage />} />
          <Route element={<RoleRoute allowedRoles={[ROLES.COORDINATOR, ROLES.ADMINISTRATOR]} />}>
            <Route path="/students/:studentId" element={<DirectoryStudentProfile />} />
          </Route>
          <Route path="/advising/preferences" element={<SchedulePreferencesPage />} />
          <Route path="/advising/*" element={<AdvisingPreferencesPage />} />
          <Route path="/schedules" element={<WeeklySchedulePage />} />
          <Route path="/schedules/courses" element={<Navigate to="/schedules" replace />} />
          <Route path="/profile" element={<ProfilePage />} />

          {/* Peer Tutor Program: open to every student */}
          <Route element={<RoleRoute allowedRoles={[ROLES.NORMAL_STUDENT, ROLES.ADVISING_STUDENT]} />}>
            <Route path="/peer-tutor" element={lazyPage(TutorProfilePage)} />
            <Route path="/peer-tutor/find" element={lazyPage(FindTutorPage)} />
            <Route path="/peer-tutor/sessions" element={lazyPage(TutorSessionsPage)} />
            <Route path="/peer-tutor/tests" element={lazyPage(TutorTestsPage)} />
          </Route>
          <Route element={<RoleRoute allowedRoles={[ROLES.ADVISOR]} />}>
            <Route path="/peer-tutor/advisor/approvals" element={lazyPage(PeerTutorApprovalsPage)} />
            <Route path="/peer-tutor/advisor/material" element={lazyPage(PeerTutorMaterialPage)} />
            <Route path="/peer-tutor/advisor/pairings" element={lazyPage(PeerTutorPairingsPage)} />
          </Route>
          <Route element={<RoleRoute allowedRoles={[ROLES.ADMINISTRATOR]} />}>
            <Route path="/peer-tutor/admin" element={lazyPage(PeerTutorPolicyPage)} />
          </Route>

          {/* Extracurricular opportunities: every student can join, the administrator manages them */}
          <Route element={<RoleRoute allowedRoles={[ROLES.NORMAL_STUDENT, ROLES.ADVISING_STUDENT]} />}>
            <Route path="/opportunities" element={lazyPage(OpportunitiesPage)} />
          </Route>
          <Route element={<RoleRoute allowedRoles={[ROLES.ADMINISTRATOR]} />}>
            <Route path="/opportunities/manage" element={lazyPage(ManageOpportunitiesPage)} />
          </Route>

          <Route element={<RoleRoute allowedRoles={[ROLES.ADMINISTRATOR]} />}>
            <Route path="/catalogue/offerings/new" element={<CreateCourseOffering />} />
            <Route path="/admin/courses/import" element={<CourseImportPage />} />
          </Route>

          <Route element={<RoleRoute allowedRoles={[ROLES.ADVISOR]} />}>
            <Route path="/advisor/students" element={<AdvisorStudents />} />
            <Route path="/advisor/students/:studentId" element={<AdvisorStudentDetails />} />
            {/* Requirement 83: Advisor requests extra credit hours for an advising student */}
            <Route path="/extra-hours/request" element={<AdvisorRequestExtraHours />} />
            <Route path="/extra-hours/request/:studentId" element={<AdvisorRequestExtraHours />} />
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
            {/* Requirements 84-87: Coordinator views, searches, filters, approves and rejects extra-hours requests */}
            <Route path="/coordinator/extra-hours" element={<CoordinatorExtraHoursRequests />} />
            <Route path="/coordinator/extra-hours-requests" element={<CoordinatorExtraHoursRequests />} />
            <Route path="/extra-hours-requests" element={<CoordinatorExtraHoursRequests />} />
            {/* Requirements 65-69: Coordinator mandatory-course removal requests */}
            <Route path="/removal-requests" element={<CoordinatorRemovalRequests />} />
            {/* Requirements 112-113: Coordinator search and review of graduation plans */}
            <Route path="/graduation-plans" element={<CoordinatorGraduationPlans />} />
            {/* Requirement 109: Coordinator approves or rejects exit-exam requests */}
            <Route path="/exit-exams" element={<CoordinatorExitExams />} />
            <Route path="/coordinator/pending-work" element={<CoordinatorPendingWork />} />
          </Route>
          <Route element={<RoleRoute allowedRoles={[ROLES.COORDINATOR, ROLES.ADMINISTRATOR]} />}>
            <Route path="/analytics" element={lazyPage(AnalyticsPage)} />
            <Route path="/schedule-history" element={<ScheduleActivityHistoryPage />} />
          </Route>

          <Route element={<RoleRoute allowedRoles={[ROLES.ADVISOR, ROLES.COORDINATOR]} />}>
            <Route path="/advisors/courses" element={<ViewAdvisorFailedUnattendedCourses />} />
            <Route path="/graduation" element={<GraduationPlansPage />} />
            {/* Requirement 63: select mandatory courses and manage draft schedule courses */}
            <Route path="/draft-courses" element={<DraftCourseSelection />} />
            <Route path="/draft-courses/:studentId" element={<DraftCourseSelection />} />
            <Route path="/auto-builder/:studentId" element={lazyPage(AutoBuilderPage)} />
            {/* Requirements 75-78: slot management in a student's draft schedule */}
            <Route path="/slot-management/:studentId" element={<SlotManagement />} />
            {/* Requirements 79-82: validation and status workflow of a draft schedule */}
            <Route path="/schedule-validation/:studentId" element={<ScheduleValidation />} />
          </Route>

          <Route element={<RoleRoute allowedRoles={[ROLES.COORDINATOR, ROLES.ADMINISTRATOR]} />}>
            {/* Requirements 124-125: filter and search schedule activity history */}
            <Route path="/schedule-activity-history" element={<ScheduleActivityHistory />} />
            <Route path="/extra-hours-hub" element={<ExtraHoursHubPage />} />
            <Route
              path="/extra-hours-financial-records"
              element={<CoordinatorExtraHoursFinancialRecordsPage />}
            />
            <Route path="/finance/extra-hours-records" element={<ExtraHoursRecords />} />
            <Route
              path="/finance/extra-hours-records/:requestId"
              element={<ExtraHoursRecordDetails />}
            />
          </Route>

          {/* Every student can see their wallet: normal students earn peer-tutor rewards there too */}
          <Route element={<RoleRoute allowedRoles={[ROLES.NORMAL_STUDENT, ROLES.ADVISING_STUDENT]} />}>
            <Route path="/wallet" element={<ViewAdvisorWalletBalTrans />} />
          </Route>
          <Route element={<RoleRoute allowedRoles={[ROLES.ADVISING_STUDENT]} />}>
            {/* Requirement 88: Coordinator-approved extra-hours requests */}
            <Route path="/extra-hours" element={<ApprovedExtraHoursRequests />} />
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
