import MyAdvisorCard from '../components/advising/MyAdvisorCard';
import AdvisingPreferencesPage from './view_advisor_schedule_page';
import { useAuth } from '../context/AuthContext';
import { ROLES } from '../constants/roles';

/**
 * The "Advising" tab.
 *  - Advisors and Coordinators: the Req 58 scheduling-preference lookup (unchanged).
 *  - Advising Students: their own advising section with the assigned advisor (Req 15).
 */
export default function AdvisingTab() {
  const { user } = useAuth();

  if (user?.role !== ROLES.ADVISING_STUDENT) return <AdvisingPreferencesPage />;

  return (
    <section className="advising-student-page">
      <header className="page-header-container">
        <div className="page-title-group">
          <p className="eyebrow">Advising</p>
          <h1>My advising</h1>
          <p className="page-subtitle">Your assigned academic advisor and how to reach them.</p>
        </div>
      </header>
      <MyAdvisorCard />
    </section>
  );
}
