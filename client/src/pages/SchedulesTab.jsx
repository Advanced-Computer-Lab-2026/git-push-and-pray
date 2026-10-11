import PlaceholderPage from '../components/common/PlaceholderPage';
import { useAuth } from '../context/AuthContext';
import { ROLES } from '../constants/roles';
import ProcessedSchedule from './ProcessedSchedule';

export default function SchedulesTab() {
  const { user } = useAuth();
  const role = user?.role?.toLowerCase();

  if (role === ROLES.NORMAL_STUDENT || role === ROLES.ADVISING_STUDENT) {
    return <ProcessedSchedule />;
  }

  return <PlaceholderPage title="Schedules" description="Weekly schedules, registered courses, standard groups, and exports." />;
}
