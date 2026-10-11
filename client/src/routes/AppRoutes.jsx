import { Route, Routes } from 'react-router-dom';
import AppShell from '../components/layout/AppShell';
import CreateStudentTemplatePage from '../pages/catalogue/CreateStudentTemplatePage';
import { NotFound, page } from '../pages/PageCatalog';
import CataloguePage from '../pages/CataloguePage';
import ProtectedRoute from './ProtectedRoute';
import RoleRoute from './RoleRoute';
import AddAdvisor from '../pages/AddAdvisor';
import ViewAdvisorFailedUnattendedCourses from '../pages/view_advisor_failed_unattended_courses';
import AcademicHistoryPage from '../pages/AcademicHistory';
import TranscriptPage from '../pages/TranscriptPage';
import CourseDetails from '../pages/CourseDetails';
import SwapGroups from '../pages/SwapGroups';
import ProcessedSchedule from '../pages/ProcessedSchedule';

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
          <Route path="/my-courses" element={<CourseDetails />} />
          <Route path="/swap-groups" element={<SwapGroups />} />
          <Route path="/my-schedule" element={<ProcessedSchedule />} />

         
          <Route path="/academic-history" element={<AcademicHistoryPage />} />
          <Route path="/academic-history/:studentId" element={<AcademicHistoryPage />} />
          <Route path="/transcript" element={<TranscriptPage />} />
          <Route path="/transcript/:studentId" element={<TranscriptPage />} />

          <Route element={<RoleRoute />}>
            <Route path="/students/*" element={<Students />} />
            <Route path="/catalogue/templates/new" element={<CreateStudentTemplatePage />} />
            <Route path="/catalogue/*" element={<CataloguePage />} />
            <Route path="/schedules/*" element={<Schedules />} />
            <Route path="/advising/*" element={<Advising />} />
            <Route path="/requests/*" element={<Requests />} />
            <Route path="/finance/*" element={<Finance />} />
            <Route path="/graduation/*" element={<Graduation />} />
            <Route path="/settings/*" element={<Settings />} />
            <Route path="/advisors" element={<AddAdvisor />} />
            <Route path="/advisors/add" element={<AddAdvisor />} />
            <Route path="/add-advisor" element={<AddAdvisor />} />
          </Route>
        </Route>
      </Route>

      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}