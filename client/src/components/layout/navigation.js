import { ROLES } from '../../constants/roles';

export const ROLE_LINKS = {
  [ROLES.NORMAL_STUDENT]: [
    { to: '/schedules', label: 'My Schedule' },
    { to: '/my-courses', label: 'Course Details' },
    { to: '/swap-groups', label: 'Swap Groups' },
    { to: '/my-schedule', label: 'Print Schedule' },
  ],
  [ROLES.ADVISING_STUDENT]: [
    { to: '/schedules', label: 'My Schedule' },
    { to: '/my-courses', label: 'Course Details' },
    { to: '/my-schedule', label: 'Print Schedule' },
    { to: '/advising', label: 'Advising' },
    { to: '/preferences', label: 'Preferences' },
    { to: '/my-graduation-plan', label: 'Graduation Plan' },
    { to: '/my-exit-exam-requests', label: 'Exit-Exam Requests' },
    { to: '/academic-history', label: 'Academic History' },
    { to: '/transcript', label: 'Transcript' },
    { to: '/wallet', label: 'My Wallet' },
    { to: '/extra-hours', label: 'Extra Hours' },
  ],
  [ROLES.ADVISOR]: [
    { to: '/advisor/students', label: 'Advisees', match: ['/advisor/students', '/academic-history', '/transcript'] },
    { to: '/schedules', label: 'Schedules' },
    { to: '/advising', label: 'Advising' },
    { to: '/advisors/courses', label: 'Mandatory Courses', match: ['/advisors/courses', '/draft-courses'] },
    { to: '/graduation', label: 'Graduation Plans', match: ['/graduation'] },
    { to: '/extra-hours-history', label: 'Extra Hours' },
  ],
  [ROLES.COORDINATOR]: [
    { to: '/students', label: 'Students', match: ['/students', '/academic-history', '/transcript'] },
    { to: '/schedules', label: 'Schedules' },
    { to: '/catalogue', label: 'Catalogue', exclude: ['/catalogue/templates'] },
    { to: '/catalogue/templates', label: 'Schedule Templates' },
    {
      to: '/advisors',
      label: 'Advisor Management',
      match: ['/advisors', '/add-advisor', '/remove-advisor', '/assign-advisor'],
      exclude: ['/advisors/courses'],
    },
    { to: '/advising', label: 'Advising' },
    { to: '/advisors/courses', label: 'Mandatory Courses', match: ['/advisors/courses', '/draft-courses'] },
    { to: '/removal-requests', label: 'Removal Requests' },
    { to: '/graduation-plans', label: 'Graduation Plans' },
    { to: '/exit-exams', label: 'Exit Exams' },
    { to: '/schedule-activity-history', label: 'Activity History' },
    {
      to: '/extra-hours-hub',
      label: 'Extra Hours',
      match: [
        '/extra-hours-hub',
        '/coordinator/extra-hours',
        '/coordinator/extra-hours-requests',
        '/extra-hours-requests',
        '/extra-hours-history',
        '/finance/extra-hours-records',
        '/extra-hours-financial-records',
      ],
    },
  ],
  [ROLES.ADMINISTRATOR]: [
    { to: '/students', label: 'Students' },
    { to: '/schedules', label: 'Schedules' },
    { to: '/schedule-activity-history', label: 'Activity History' },
    {
      to: '/extra-hours-hub',
      label: 'Extra Hours',
      match: [
        '/extra-hours-hub',
        '/coordinator/extra-hours',
        '/coordinator/extra-hours-requests',
        '/extra-hours-requests',
        '/extra-hours-history',
        '/finance/extra-hours-records',
        '/extra-hours-financial-records',
      ],
    },
    { to: '/catalogue', label: 'Catalogue & Terms' },
    { to: '/admin/courses/import', label: 'Import Courses' },
  ],
};

// Profile & Notifications are placed as top-right header controls; Mails stays in sidebar.
const COMMON_LINKS = [
  { to: '/mails', label: 'Mails', isMail: true },
];

export const getNavigationLinks = (role) => [
  { to: '/dashboard', label: 'Dashboard' },
  ...(ROLE_LINKS[role] || []),
  ...COMMON_LINKS,
];

export const getDashboardLinks = (role) => ROLE_LINKS[role] || [];
