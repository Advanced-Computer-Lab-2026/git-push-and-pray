// Sidebar icons. Lucide-style 24px line icons drawn on one grid and stroke
// weight so the whole rail reads as one set. The most specific path checks
// come first (e.g. "schedule-activity-history" is activity, not a calendar).
const ICONS = {
  dashboard: (
    <>
      <rect x="3" y="3" width="7" height="9" rx="1.5" />
      <rect x="14" y="3" width="7" height="5" rx="1.5" />
      <rect x="14" y="12" width="7" height="9" rx="1.5" />
      <rect x="3" y="16" width="7" height="5" rx="1.5" />
    </>
  ),
  calendar: (
    <>
      <rect x="3" y="4" width="18" height="17" rx="2" />
      <path d="M16 2v4M8 2v4M3 10h18" />
      <path d="M8 14h2M14 14h2M8 17.5h2" />
    </>
  ),
  printer: (
    <>
      <path d="M6 9V3h12v6" />
      <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
      <rect x="6" y="14" width="12" height="7" rx="1" />
    </>
  ),
  swap: (
    <>
      <path d="m16 3 4 4-4 4" />
      <path d="M20 7H4" />
      <path d="m8 21-4-4 4-4" />
      <path d="M4 17h16" />
    </>
  ),
  swapPeople: (
    <>
      <circle cx="6" cy="6" r="2.5" />
      <path d="M2 14c0-2.2 1.8-4 4-4s4 1.8 4 4" />
      <circle cx="18" cy="6" r="2.5" />
      <path d="M14 14c0-2.2 1.8-4 4-4s4 1.8 4 4" />
      <path d="M5 17h14" />
      <path d="m17 15 2 2-2 2" />
      <path d="M19 21H5" />
      <path d="m7 19-2 2 2 2" />
    </>
  ),
  book: (
    <>
      <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
      <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
    </>
  ),
  template: (
    <>
      <rect x="3" y="3" width="18" height="18" rx="2" />
      <path d="M3 9h18M9 21V9" />
    </>
  ),
  upload: (
    <>
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <path d="m17 8-5-5-5 5" />
      <path d="M12 3v12" />
    </>
  ),
  compass: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="m15.5 8.5-2 5-5 2 2-5 5-2z" />
    </>
  ),
  users: (
    <>
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
    </>
  ),
  userCog: (
    <>
      <circle cx="9" cy="7" r="4" />
      <path d="M3 21v-2a4 4 0 0 1 4-4h4" />
      <circle cx="18" cy="17" r="2.5" />
      <path d="M18 13v1.5M18 19.5V21M14.5 17H16M20 17h1.5" />
    </>
  ),
  sliders: (
    <>
      <path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3" />
      <path d="M1 14h6M9 8h6M17 16h6" />
    </>
  ),
  graduation: (
    <>
      <path d="M22 10 12 5 2 10l10 5 10-5z" />
      <path d="M6 12v5c3 2.5 9 2.5 12 0v-5" />
    </>
  ),
  clipboard: (
    <>
      <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
      <rect x="8" y="2" width="8" height="4" rx="1" />
      <path d="m9 14 2 2 4-4" />
    </>
  ),
  history: (
    <>
      <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
      <path d="M3 3v5h5" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  file: (
    <>
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <path d="M14 2v6h6M16 13H8M16 17H8" />
    </>
  ),
  wallet: (
    <>
      <path d="M21 12V7H5a2 2 0 0 1 0-4h14v4" />
      <path d="M3 5v14a2 2 0 0 0 2 2h16v-5" />
      <path d="M18 12a2 2 0 0 0 0 4h4v-4Z" />
    </>
  ),
  clockPlus: (
    <>
      <path d="M21 12a9 9 0 1 1-9-9" />
      <path d="M12 7v5l3 2" />
      <path d="M19 2v6M16 5h6" />
    </>
  ),
  fileX: (
    <>
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <path d="M14 2v6h6M9.5 12.5l5 5M14.5 12.5l-5 5" />
    </>
  ),
  activity: <path d="M22 12h-4l-3 9L9 3l-3 9H2" />,
  bell: (
    <>
      <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
      <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
    </>
  ),
  listCheck: (
    <>
      <path d="M11 6h10M11 12h10M11 18h10" />
      <path d="m3 6 1.5 1.5L7 5M3 12l1.5 1.5L7 11M3 18l1.5 1.5L7 17" />
    </>
  ),
  briefcase: (
    <>
      <rect x="2" y="7" width="20" height="14" rx="2" />
      <path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2M2 13h20" />
    </>
  ),
  fallback: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 8v4M12 16h.01" />
    </>
  ),
};

const TUTOR_ICONS = {
  '/peer-tutor': 'graduation',
  '/peer-tutor/find': 'compass',
  '/peer-tutor/sessions': 'calendar',
  '/peer-tutor/tests': 'clipboard',
  '/peer-tutor/advisor/approvals': 'listCheck',
  '/peer-tutor/advisor/material': 'book',
  '/peer-tutor/advisor/pairings': 'users',
  '/peer-tutor/admin': 'sliders',
};

const RULES = [
  [(p) => p === '/dashboard', 'dashboard'],
  [(p) => p === '/my-schedule', 'printer'],
  [(p) => p.includes('opportunities'), 'briefcase'],
  [(p) => p.includes('activity'), 'history'],
  [(p) => p.includes('template'), 'template'],
  [(p) => p.includes('import'), 'upload'],
  [(p) => p.includes('pending-work'), 'listCheck'],
  [(p) => p.includes('swap-request'), 'swapPeople'],
  [(p) => p.includes('swap'), 'swap'],
  [(p) => p.includes('slot-change'), 'swap'],
  [(p) => p.includes('schedule'), 'calendar'],
  [(p) => p.includes('preference'), 'sliders'],
  [(p) => p.includes('removal'), 'fileX'],
  [(p) => p.includes('graduation'), 'graduation'],
  [(p) => p.includes('exam'), 'clipboard'],
  [(p) => p.includes('advisor/students') || p === '/students', 'users'],
  [(p) => p === '/advisors', 'userCog'],
  [(p) => p === '/advisors/courses', 'listCheck'],
  [(p) => p.includes('notification'), 'bell'],
  [(p) => p.includes('course') || p.includes('catalogue'), 'book'],
  [(p) => p.includes('advising'), 'compass'],
  [(p) => p.includes('risk-radar') || p.includes('analytics'), 'activity'],
  [(p) => p.includes('roadmap'), 'compass'],
  [(p) => p.includes('academic') || p.includes('transcript'), 'file'],
  [(p) => p.includes('wallet'), 'wallet'],
  [(p) => p.includes('extra-hours') || p.includes('finance'), 'clockPlus'],
  [(p) => p.includes('student'), 'users'],
];

export function getNavLinkIcon(to = '') {
  const path = to.toLowerCase();
  const name = TUTOR_ICONS[path] || RULES.find(([test]) => test(path))?.[1] || 'fallback';
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {ICONS[name]}
    </svg>
  );
}
