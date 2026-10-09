import PlaceholderPage from '../components/common/PlaceholderPage';
import LoginPage from './LoginPage';
import NotificationsPage from './NotificationsPage';
import ProfilePage from './ProfilePage';

const pages = {
  Login: ['Login', 'GUC account login and password reset entry point.'],
  Dashboard: ['Dashboard', 'Role-aware work summary, notifications, and pending actions.'],
  Students: ['Student Directory', 'Search, filters, workflow status, profiles, and academic history.'],
  Catalogue: ['Academic Catalogue', 'Terms, courses, offerings, slots, CSV imports, and standard templates.'],
  Schedules: ['Schedules', 'Weekly schedules, registered courses, standard groups, and exports.'],
  Advising: ['Advising Workspace', 'Draft schedules, preferences, validation, mandatory courses, and approvals.'],
  Requests: ['Requests', 'Swaps, slot changes, mandatory-course removals, and extra-hours requests.'],
  Finance: ['Extra-hours Finance', 'Wallet, payments, deferred charges, receipts, and financial records.'],
  Graduation: ['Graduation Planning', 'Graduation plans and exit-exam requests.'],
  Settings: ['Profile & Integrations', 'Profile, notifications, password, and calendar connection settings.'],
};

export function page(name) {
  if (name === 'Login') {
    return LoginPage;
  }
  if (name === 'Settings') {
    return ProfilePage;
  }
  if (name === 'Notifications') {
    return NotificationsPage;
  }
  const [title, description] = pages[name];
  return () => <PlaceholderPage title={title} description={description} />;
}

export const NotFound = () => <PlaceholderPage title="Page not found" description="The requested route does not exist." />;
export { LoginPage, ProfilePage };
