import StudentDirectory from '../components/students/StudentDirectory';
import StudentSchedulingPreferences from './StudentSchedulingPreferences';
import { useAuth } from '../context/AuthContext';

/**
 * StudentsPage — role-aware:
 *  - Coordinators / Advisors / Administrators see the full Student Directory
 *  - Advising Students see their own Scheduling Preferences form
 */
export default function StudentsPage() {
  const { user } = useAuth();
  const role = user?.role || '';

  if (role === 'advising-student' || role === 'normal-student') {
    return <StudentSchedulingPreferences />;
  }

  // coordinator, advisor, administrator
  return <StudentDirectory canManageAccounts={role === 'administrator'} />;
}
