import { createTheme } from '@mui/material/styles';

// Campus Ledger (see .taste-skill/direction.md). Values mirror styles/variables.css (light mode).
// MUI needs concrete colours to derive hover/disabled states, so the tokens are repeated here;
// change both together. Components read the CSS variables wherever they can so dark mode follows.
const FONT = "'IBM Plex Sans', 'Segoe UI', system-ui, -apple-system, Roboto, sans-serif";
const SERIF = "'Source Serif 4', Georgia, 'Times New Roman', serif";

const theme = createTheme({
  cssVariables: false,
  palette: {
    mode: 'light',
    primary: { main: '#1565c0', dark: '#0d47a1', light: '#90caf9', contrastText: '#ffffff' },
    secondary: { main: '#e5a823', contrastText: '#0b2545' },
    success: { main: '#1b5e20' },
    warning: { main: '#8a4b00' },
    error: { main: '#b3261e' },
    info: { main: '#0d47a1' },
    background: { default: '#f6f4ee', paper: '#ffffff' },
    text: { primary: '#0b2545', secondary: '#59616b' },
    divider: '#e4dfd2',
  },
  shape: { borderRadius: 4 },
  spacing: 8,
  typography: {
    fontFamily: FONT,
    fontSize: 14,
    h1: { fontFamily: SERIF, fontSize: '1.75rem', fontWeight: 600, lineHeight: 1.2 },
    h2: { fontSize: '1.125rem', fontWeight: 600, lineHeight: 1.3 },
    h3: { fontSize: '1rem', fontWeight: 600, lineHeight: 1.3 },
    body1: { fontSize: '1rem', lineHeight: 1.5 },
    body2: { fontSize: '0.875rem', lineHeight: 1.5 },
    caption: { fontSize: '0.75rem' },
    button: { textTransform: 'none', fontWeight: 600 },
  },
  transitions: {
    duration: { shortest: 150, shorter: 150, short: 200, standard: 200, complex: 250 },
    easing: { easeOut: 'cubic-bezier(0.23, 1, 0.32, 1)' },
  },
  components: {
    MuiButtonBase: { defaultProps: { disableRipple: true } },
    MuiButton: {
      defaultProps: { disableElevation: true },
      styleOverrides: { root: { minHeight: 44 } },
    },
    MuiIconButton: { styleOverrides: { root: { minWidth: 44, minHeight: 44 } } },
    MuiPaper: { styleOverrides: { root: { backgroundImage: 'none' } } },
    MuiDrawer: { styleOverrides: { paper: { backgroundImage: 'none', backgroundColor: 'var(--bg-surface)', color: 'var(--text-body)' } } },
    MuiMenu: { styleOverrides: { paper: { border: '1px solid var(--border-subtle)', boxShadow: 'var(--shadow-lg)' } } },
    MuiMenuItem: { styleOverrides: { root: { minHeight: 44, fontSize: '0.875rem', '@media (min-width:600px)': { minHeight: 44 } } } },
    MuiBottomNavigation: { styleOverrides: { root: { height: 60, backgroundColor: 'var(--rail-bg)' } } },
    MuiBottomNavigationAction: {
      styleOverrides: {
        root: {
          minWidth: 0,
          padding: '6px 4px 8px',
          color: 'rgba(255,255,255,0.72)',
          '&.Mui-selected': { color: '#ffffff' },
        },
        label: { fontSize: '0.75rem', fontFamily: FONT, fontWeight: 500, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '100%', '&.Mui-selected': { fontSize: '0.75rem', fontWeight: 600 } },
      },
    },
    MuiTooltip: { defaultProps: { enterTouchDelay: 0 } },
  },
});

export default theme;
