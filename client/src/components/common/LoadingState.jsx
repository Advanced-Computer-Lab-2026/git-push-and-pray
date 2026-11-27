import './LoadingState.css';

export default function LoadingState({ label, className = '', as = 'div', compact = false, style }) {
  const Element = as;
  const classes = ['site-loading-state', compact && 'is-compact', className].filter(Boolean).join(' ');

  return (
    <Element className={classes} role="status" aria-live="polite" style={style}>
      <span className="site-loading-orbit" aria-hidden="true" />
      <span>{label}</span>
    </Element>
  );
}
