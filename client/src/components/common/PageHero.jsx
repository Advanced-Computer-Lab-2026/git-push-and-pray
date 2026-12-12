import { useRef, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { findNavContext } from '../layout/navigation';
import { getNavLinkIcon } from '../layout/navIcons';
import './PageHero.css';

/*
  Shared page header: the dashboard's visual language in a compact band.
  - Emblem: the page's own sidebar icon with an orbiting dot (click: ripple + quick spin).
  - Eyebrow: defaults to the page's sidebar section ("Scheduling", "Requests"…).
  - A real <h1> with exactly the text the page passes, so headings, tests and
    screen readers are unchanged.
  - `actions` render on the right; `children` render under the subtitle.
  Works without a router or auth provider (some page tests render without them).
*/

function useOptionalRole() {
  try {
    return useAuth()?.user?.role?.toLowerCase() || null;
  } catch {
    return null;
  }
}

const currentPath = () => (typeof window !== 'undefined' ? window.location.pathname : '/');

export default function PageHero({
  title,
  subtitle,
  eyebrow,
  actions,
  children,
  motif,
  iconPath,
  titleId,
  titleClassName,
  tone = 'default',
}) {
  const role = useOptionalRole();
  const pathname = currentPath();
  const context = findNavContext(role, pathname);
  const label = eyebrow && eyebrow !== title ? eyebrow : null;
  const icon = getNavLinkIcon(iconPath || context.link?.to || pathname);

  const [pulses, setPulses] = useState([]);
  const nextId = useRef(0);
  const pulse = () => {
    nextId.current += 1;
    const id = nextId.current;
    setPulses((list) => [...list.slice(-3), id]);
  };

  return (
    <header className={`page-hero tone-${tone}`}>
      <div className="page-hero-glow" aria-hidden="true" />
      {motif ?? (<svg className="page-hero-motif" viewBox="0 0 320 160" aria-hidden="true" focusable="false">
        <g className="page-hero-motif-spin">
          <circle cx="250" cy="80" r="118" className="page-hero-motif-ring is-dashed" />
        </g>
        <circle cx="250" cy="80" r="84" className="page-hero-motif-ring" />
        <circle cx="250" cy="80" r="50" className="page-hero-motif-ring" />
        <g className="page-hero-motif-orbit">
          <circle cx="334" cy="80" r="4" className="page-hero-motif-dot" />
        </g>
        <g className="page-hero-motif-orbit is-slow">
          <circle cx="250" cy="-38" r="3" className="page-hero-motif-dot is-blue" />
        </g>
      </svg>)}

      <button
        type="button"
        className="page-hero-emblem"
        onClick={pulse}
        aria-hidden="true"
        tabIndex={-1}
      >
        <span className="page-hero-emblem-icon">{icon}</span>
        <span className="page-hero-emblem-orbit"><span /></span>
        {pulses.map((id) => (
          <span
            key={id}
            className="page-hero-emblem-pulse"
            onAnimationEnd={() => setPulses((list) => list.filter((item) => item !== id))}
          />
        ))}
      </button>

      <div className="page-hero-text">
        {label && <p className="page-hero-eyebrow">{label}</p>}
        <h1 id={titleId} className={`page-hero-title ${titleClassName || ''}`.trim()}>{title}</h1>
        {subtitle && (typeof subtitle === 'string'
          ? <p className="page-hero-subtitle">{subtitle}</p>
          : <div className="page-hero-subtitle">{subtitle}</div>)}
        {children && <div className="page-hero-extra">{children}</div>}
      </div>

      {actions && <div className="page-hero-actions">{actions}</div>}
    </header>
  );
}
