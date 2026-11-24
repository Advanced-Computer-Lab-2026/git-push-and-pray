import MyAdvisorCard from '../components/advising/MyAdvisorCard';
import AdvisingPreferencesPage from './view_advisor_schedule_page';
import { useAuth } from '../context/AuthContext';
import { ROLES } from '../constants/roles';
import PageHero from '../components/common/PageHero';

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
      <PageHero
        eyebrow="Advising"
        title="My advising"
        subtitle="Your assigned academic advisor and how to reach them."
      />
      <MyAdvisorCard />
    </section>
  );
}
