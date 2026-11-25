import './BrandLogo.css';

/*
  Nazamly brand (Brand Blueprint v3).
  - The logo IS the first letter: the "N" of Nazamly is drawn as one tapered stroke,
    an Arabic noon turned over so it reads as a Latin n, with the noon's dot as a
    single amber point under the arch. The rest of the name ("azamly") follows it,
    so the wordmark reads "Nazamly".
  - A line-drawn calendar stands beside the name as the product symbol.
  Rules: never stretch, rotate or recolour the mark; no shadows or gradients on it.
*/

// The N swash: thick left leg, arch, tapering to a fine right tip (viewBox 0 0 40 40).
const SWASH_PATH = 'M4 36C4 17 11.5 5 21 5c9.5 0 15 10 15 31h-1.4C34.6 18 29 11 21 11c-6.5 0-10 8-10 25Z';

export const BRAND_NAME = 'Nazamly';
export const BRAND_NAME_AR = 'نظّملي';
export const BRAND_TAGLINE = 'Your schedule, sorted.';

/** The N swash on its own (used as the first letter of the wordmark and in the monogram). */
export function BrandMark({ className = '', dotTone = 'amber', title }) {
  return (
    <svg
      className={`nz-mark ${className}`.trim()}
      viewBox="0 0 40 40"
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : 'true'}
      focusable="false"
    >
      <path d={SWASH_PATH} fill="currentColor" />
      <circle cx="22.5" cy="27" r="3.6" className={`nz-mark-dot is-${dotTone}`} />
    </svg>
  );
}

/** The product symbol: a line-drawn calendar. */
export function BrandSymbol({ className = '' }) {
  return (
    <svg className={`nz-symbol ${className}`.trim()} viewBox="0 0 40 40" aria-hidden="true" focusable="false">
      <rect x="4.5" y="7.5" width="31" height="28" rx="6.5" fill="none" stroke="currentColor" strokeWidth="3" />
      <path d="M13 3.5v7M27 3.5v7" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
      <path d="M4.5 15.5h31" stroke="currentColor" strokeWidth="3" />
      {[11, 17.5, 24].map((x) => [20.5, 27].map((y) => (
        <rect key={`${x}-${y}`} x={x} y={y} width="5" height="4.5" rx="1.4" fill="currentColor" />
      )))}
    </svg>
  );
}

/**
 * Lockup: calendar symbol | Nazamly wordmark (N swash + "azamly").
 * tone: 'dark' (white letters on ink), 'light' (ink on white), 'amber' (ink on amber).
 */
export default function BrandLogo({ tone = 'dark', showSymbol = true, className = '', size = 'md' }) {
  return (
    <span className={`nz-logo tone-${tone} size-${size} ${className}`.trim()} role="img" aria-label={BRAND_NAME}>
      {showSymbol && (
        <>
          <BrandSymbol className="nz-logo-symbol" />
          <span className="nz-logo-divider" aria-hidden="true" />
        </>
      )}
      <span className="nz-wordmark" aria-hidden="true">
        {/* "N" of Nazamly */}
        <BrandMark className="nz-wordmark-n" dotTone={tone === 'amber' ? 'ink' : 'amber'} />
        <span className="nz-wordmark-text">azamly</span>
      </span>
    </span>
  );
}

/** Monogram: the N swash with its amber dot on an ink tile (favicon, mobile, badges). */
export function BrandMonogram({ className = '', size = 40 }) {
  return (
    <span className={`nz-monogram ${className}`.trim()} style={{ width: size, height: size }} role="img" aria-label={BRAND_NAME}>
      <BrandMark className="nz-monogram-mark" />
    </span>
  );
}
