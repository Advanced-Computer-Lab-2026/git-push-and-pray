import { Navigate } from 'react-router-dom';
import StudentDirectory from '../components/students/StudentDirectory';
import { useAuth } from '../context/AuthContext';
import { ROLES } from '../constants/roles';
import AdvisorStudentDetails from './AdvisorStudentDetails';

export function DirectoryStudentProfile() {
  const { user } = useAuth();
  return <AdvisorStudentDetails directory
    canViewRecords={user?.role === ROLES.COORDINATOR}
    canViewScheduleHistory={user?.role === ROLES.COORDINATOR || user?.role === ROLES.ADMINISTRATOR}
    canChangeAccountStatus={user?.role === ROLES.ADMINISTRATOR} />;
}

/**
 * StudentsPage — role-aware:
 *  - Coordinators / Administrators see the full Student Directory (Reqs 6-10)
 *  - Advisors use their advising student list (Reqs 50-53)
 *  - Advising Students are sent to their Scheduling Preferences (Req 57)
 *  - Normal Students have no student directory
 */
export default function StudentsPage() {
  const { user } = useAuth();
  const role = user?.role || '';

  if (role === ROLES.ADVISING_STUDENT) return <Navigate to="/preferences" replace />;
  if (role === ROLES.ADVISOR) return <Navigate to="/advisor/students" replace />;
  if (role === ROLES.NORMAL_STUDENT) return <Navigate to="/unauthorized" replace />;

  return (
    <StudentDirectory
      canChangeAccountStatus={role === ROLES.ADMINISTRATOR}
      canViewRecords={role === ROLES.COORDINATOR}
      canViewScheduleHistory={role === ROLES.COORDINATOR || role === ROLES.ADMINISTRATOR}
    />
  );
}
