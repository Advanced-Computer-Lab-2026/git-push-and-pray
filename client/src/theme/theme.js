import { createTheme } from '@mui/material/styles';

// Values mirror styles/variables.css (light mode). MUI needs concrete colours to derive
// hover/disabled states, so the tokens are repeated here; change both together.
const FONT = "'Inter', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";

const theme = createTheme({
  cssVariables: false,
  palette: {
    mode: 'light',
    primary: { main: '#1565c0', dark: '#0d47a1', light: '#90caf9', contrastText: '#ffffff' },
    secondary: { main: '#e5a823', contrastText: '#16202a' },
    success: { main: '#1b5e20' },
    warning: { main: '#8a4b00' },
    error: { main: '#b3261e' },
    info: { main: '#0d47a1' },
    background: { default: '#f1f6fc', paper: '#ffffff' },
    text: { primary: '#1e293b', secondary: '#4a5f6b' },
    divider: 'rgba(144, 202, 249, 0.45)',
  },
  shape: { borderRadius: 8 },
  spacing: 8,
  typography: {
    fontFamily: FONT,
    fontSize: 14,
    h1: { fontSize: '1.75rem', fontWeight: 700, lineHeight: 1.25 },
    h2: { fontSize: '1.375rem', fontWeight: 700, lineHeight: 1.25 },
    h3: { fontSize: '1.125rem', fontWeight: 600, lineHeight: 1.3 },
    body1: { fontSize: '1rem', lineHeight: 1.5 },
    body2: { fontSize: '0.875rem', lineHeight: 1.5 },
    caption: { fontSize: '0.75rem' },
    button: { textTransform: 'none', fontWeight: 600 },
  },
  transitions: {
    duration: { shortest: 150, shorter: 150, short: 200, standard: 200, complex: 250 },
    easing: { easeOut: 'cubic-bezier(0.22, 1, 0.36, 1)' },
  },
  components: {
    MuiButtonBase: { defaultProps: { disableRipple: true } },
    MuiButton: {
      defaultProps: { disableElevation: true },
      styleOverrides: { root: { minHeight: 44 } },
    },
    MuiIconButton: { styleOverrides: { root: { minWidth: 44, minHeight: 44 } } },
    MuiPaper: { styleOverrides: { root: { backgroundImage: 'none' } } },
    MuiDrawer: { styleOverrides: { paper: { backgroundImage: 'none' } } },
    MuiMenuItem: { styleOverrides: { root: { minHeight: 44 } } },
    MuiTooltip: { defaultProps: { enterTouchDelay: 0 } },
  },
});

export default theme;
