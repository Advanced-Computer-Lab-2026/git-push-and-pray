// One icon set for the whole app: 24px grid, 1.75 stroke, round joins, currentColor.
// Icons are decorative by default (aria-hidden); pass `label` when the icon is the only content.
const PATHS = {
  home: <path d="M4 11l8-6.5 8 6.5M6 10v9h12v-9M10 19v-5h4v5" />,
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  bell: <path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2.5h-15L6 16zM10 21h4" />,
  mail: <path d="M4 6h16v12H4zM4 7l8 6 8-6" />,
  inbox: <path d="M4 13l2.5-7h11L20 13v5H4v-5zM4 13h4.5l1 2h5l1-2H20" />,
  calendar: <path d="M5 6h14v14H5zM5 10h14M9 4v4M15 4v4" />,
  clock: <path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2" />,
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  alert: <path d="M12 4l9 16H3l9-16zM12 10v4.5M12 17.2v.3" />,
  info: <path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v6M12 7.5v.3" />,
  search: <path d="M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM16.5 16.5L20 20" />,
  refresh: <path d="M19 6v5h-5M5 18v-5h5M18.2 11A6.5 6.5 0 0 0 6.6 8.2M5.8 13a6.5 6.5 0 0 0 11.6 2.8" />,
  chevronLeft: <path d="M14.5 6l-6 6 6 6" />,
  chevronRight: <path d="M9.5 6l6 6-6 6" />,
  chevronDown: <path d="M6 9.5l6 6 6-6" />,
  arrowUp: <path d="M12 19V5M6 11l6-6 6 6" />,
  arrowDown: <path d="M12 5v14M6 13l6 6 6-6" />,
  sort: <path d="M8 9l4-4 4 4M8 15l4 4 4-4" />,
  grip: <path d="M9 6v.01M15 6v.01M9 12v.01M15 12v.01M9 18v.01M15 18v.01" strokeWidth="2.5" />,
  book: <path d="M5 5h10a4 4 0 0 1 4 4v10H9a4 4 0 0 1-4-4V5zM9 9h6M9 13h4" />,
  list: <path d="M9 7h11M9 12h11M9 17h11M4.5 7v.01M4.5 12v.01M4.5 17v.01" />,
  user: <path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20a7.5 7.5 0 0 1 15 0" />,
  logout: <path d="M10 5H5v14h5M14 8l4 4-4 4M18 12H9" />,
  download: <path d="M12 4v11M7 11l5 5 5-5M5 20h14" />,
  print: <path d="M7 9V4h10v5M7 17H5V9h14v8h-2M7 14h10v6H7z" />,
};

export default function Icon({ name, size = 20, label, className = '' }) {
  const path = PATHS[name];
  if (!path) return null;
  return (
    <svg
      className={`ui-icon ${className}`.trim()}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      role={label ? 'img' : undefined}
      aria-label={label || undefined}
      aria-hidden={label ? undefined : true}
      focusable="false"
    >
      {path}
    </svg>
  );
}
