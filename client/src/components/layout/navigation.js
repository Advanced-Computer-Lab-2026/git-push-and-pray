import { ROLES } from '../../constants/roles';

// `group` decides which sidebar section a link sits in. Sections appear in the
// order their first link appears, so the dashboard card order (getDashboardLinks)
// stays exactly as before.
export const ROLE_LINKS = {
  [ROLES.NORMAL_STUDENT]: [
    { to: '/schedules', label: 'My Schedule', group: 'Schedule' },
    { to: '/my-schedule', label: 'Print Schedule', group: 'Schedule' },
    { to: '/swap-groups', label: 'Swap Groups', group: 'Schedule' },
    { to: '/swap-requests', label: 'Swap Requests', group: 'Schedule' },
    { to: '/peer-tutor', label: 'Tutor Profile', group: 'Peer Tutoring', exclude: ['/peer-tutor/find', '/peer-tutor/sessions', '/peer-tutor/tests'] },
    { to: '/peer-tutor/find', label: 'Find a Tutor', group: 'Peer Tutoring' },
    { to: '/peer-tutor/sessions', label: 'Tutoring Sessions', group: 'Peer Tutoring' },
    { to: '/peer-tutor/tests', label: 'Practice Tests', group: 'Peer Tutoring' },
    { to: '/wallet', label: 'My Wallet', group: 'Finance' },
    { to: '/opportunities', label: 'Opportunities', group: 'Campus Life' },
  ],
  [ROLES.ADVISING_STUDENT]: [
    { to: '/schedules', label: 'My Schedule', group: 'Schedule' },
    { to: '/my-schedule', label: 'Print Schedule', group: 'Schedule' },
    { to: '/advising', label: 'Advising', group: 'Advising' },
    { to: '/preferences', label: 'Preferences', group: 'Schedule' },
    { to: '/slot-changes', label: 'Slot Changes', group: 'Schedule' },
    { to: '/my-graduation-plan', label: 'Graduation Plan', group: 'Advising' },
    { to: '/my-exit-exam-requests', label: 'Exit-Exam Requests', group: 'Advising' },
    { to: '/academic-history', label: 'Academic History', group: 'Records' },
    { to: '/transcript', label: 'Transcript', group: 'Records' },
    { to: '/roadmap', label: 'Degree Roadmap', group: 'Records' },
    { to: '/wallet', label: 'My Wallet', group: 'Finance' },
    { to: '/extra-hours', label: 'Extra Hours', group: 'Finance' },
    { to: '/peer-tutor', label: 'Tutor Profile', group: 'Peer Tutoring', exclude: ['/peer-tutor/find', '/peer-tutor/sessions', '/peer-tutor/tests'] },
    { to: '/peer-tutor/find', label: 'Find a Tutor', group: 'Peer Tutoring' },
    { to: '/peer-tutor/sessions', label: 'Tutoring Sessions', group: 'Peer Tutoring' },
    { to: '/peer-tutor/tests', label: 'Practice Tests', group: 'Peer Tutoring' },
    { to: '/opportunities', label: 'Opportunities', group: 'Campus Life' },
  ],
  [ROLES.ADVISOR]: [
    { to: '/advisor/students', label: 'Advisees', group: 'Students', match: ['/advisor/students', '/academic-history', '/transcript', '/roadmap'] },
    { to: '/risk-radar', label: 'Risk Radar', group: 'Students' },
    { to: '/schedules', label: 'Schedules', group: 'Scheduling' },
    { to: '/advising', label: 'Advising', group: 'Students' },
    { to: '/slot-change-requests', label: 'Slot Changes', group: 'Students' },
    { to: '/advisors/courses', label: 'Mandatory Courses', group: 'Scheduling', match: ['/advisors/courses', '/draft-courses'] },
    { to: '/graduation', label: 'Graduation Plans', group: 'Plans & Requests', match: ['/graduation'] },
    { to: '/extra-hours/request', label: 'Request Extra Hours', group: 'Finance', match: ['/extra-hours/request'] },
    { to: '/extra-hours-history', label: 'Extra Hours', group: 'Finance' },
    { to: '/peer-tutor/advisor/approvals', label: 'Tutor Approvals', group: 'Peer Tutoring' },
    { to: '/peer-tutor/advisor/material', label: 'Material & Tests', group: 'Peer Tutoring' },
    { to: '/peer-tutor/advisor/pairings', label: 'Pairing Monitor', group: 'Peer Tutoring' },
  ],
  [ROLES.COORDINATOR]: [
    { to: '/students', label: 'Students', group: 'People', match: ['/students', '/academic-history', '/transcript', '/roadmap'] },
    { to: '/risk-radar', label: 'Risk Radar', group: 'People' },
    { to: '/analytics', label: 'Analytics', group: 'Scheduling' },
    { to: '/schedules', label: 'Schedules', group: 'Scheduling' },
    { to: '/catalogue', label: 'Catalogue', group: 'Courses', exclude: ['/catalogue/templates'] },
    { to: '/catalogue/templates', label: 'Schedule Templates', group: 'Scheduling' },
    {
      to: '/advisors',
      label: 'Advisor Management',
      group: 'People',
      match: ['/advisors', '/add-advisor', '/remove-advisor', '/assign-advisor'],
      exclude: ['/advisors/courses'],
    },
    { to: '/advising', label: 'Advising', group: 'People' },
    { to: '/advisors/courses', label: 'Mandatory Courses', group: 'Courses', match: ['/advisors/courses', '/draft-courses'] },
    { to: '/coordinator/pending-work', label: 'Pending Work', group: 'Requests' },
    { to: '/removal-requests', label: 'Removal Requests', group: 'Requests' },
    { to: '/slot-change-requests', label: 'Slot Changes', group: 'Requests' },
    { to: '/graduation-plans', label: 'Graduation Plans', group: 'Requests' },
    { to: '/exit-exams', label: 'Exit Exams', group: 'Requests' },
    { to: '/schedule-activity-history', label: 'Activity History', group: 'Scheduling' },
    { to: '/schedule-history', label: 'Processing History', group: 'Scheduling' },
    {
      to: '/extra-hours-hub',
      label: 'Extra Hours',
      group: 'Finance',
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
    { to: '/students', label: 'Students', group: 'Scheduling' },
    { to: '/risk-radar', label: 'Risk Radar', group: 'Scheduling' },
    { to: '/analytics', label: 'Analytics', group: 'Scheduling' },
    { to: '/schedules', label: 'Schedules', group: 'Scheduling' },
    { to: '/schedule-activity-history', label: 'Activity History', group: 'Scheduling' },
    { to: '/schedule-history', label: 'Processing History', group: 'Scheduling' },
    {
      to: '/extra-hours-hub',
      label: 'Extra Hours',
      group: 'Finance',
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
    { to: '/catalogue', label: 'Catalogue & Terms', group: 'Catalogue' },
    { to: '/admin/courses/import', label: 'Import Courses', group: 'Catalogue' },
    { to: '/peer-tutor/admin', label: 'Peer Tutor Program', group: 'Peer Tutoring' },
    { to: '/opportunities/manage', label: 'Opportunities', group: 'Campus Life' },
  ],
};

const DASHBOARD_LINK = { to: '/dashboard', label: 'Dashboard' };

// Profile and Notifications live in the top bar.
export const getNavigationLinks = (role) => [DASHBOARD_LINK, ...(ROLE_LINKS[role] || [])];

// Sidebar sections: the dashboard on its own, then one titled section per group.
export const getNavigationSections = (role) => {
  const sections = [{ id: 'overview', label: null, links: [DASHBOARD_LINK] }];
  const byGroup = new Map();
  (ROLE_LINKS[role] || []).forEach((link) => {
    const label = link.group || 'More';
    if (!byGroup.has(label)) {
      const section = { id: label.toLowerCase().replace(/[^a-z]+/g, '-'), label, links: [] };
      byGroup.set(label, section);
      sections.push(section);
    }
    byGroup.get(label).links.push(link);
  });
  return sections;
};

export const getDashboardLinks = (role) => ROLE_LINKS[role] || [];

const within = (pathname, path) => pathname === path || pathname.startsWith(`${path}/`);

export const isNavLinkActive = (pathname, link) =>
  (link.match || [link.to]).some((path) => within(pathname, path)) &&
  !(link.exclude || []).some((path) => within(pathname, path));

// The sidebar section and link a path belongs to, for this role (falls back to any role).
export const findNavContext = (role, pathname) => {
  const roles = role && ROLE_LINKS[role] ? [role, ...Object.keys(ROLE_LINKS)] : Object.keys(ROLE_LINKS);
  for (const candidate of roles) {
    const link = (ROLE_LINKS[candidate] || []).find((item) => isNavLinkActive(pathname, item));
    if (link) return { group: link.group || null, link };
  }
  return { group: null, link: null };
};
