import './PeerTutor.css';

/*
  Peer-tutoring page header. Each page gets its own animated emblem (matching its sidebar icon)
  instead of one shared book: the drawing traces itself in on load, then a small loop keeps it alive.
  Everything rests under prefers-reduced-motion (see PeerTutor.css).
*/
const PANEL = '#242a31';

const ART = {
  // Material & tests: a book feeding a page that the AI writes line by line.
  material: (
    <>
      <g className="pt-art-draw">
        <path fill={PANEL} d="M14 74 66 46 Q84 39 99 53 Q115 39 131 45 L172 66 122 96 Q110 92 99 101 Q86 92 72 95 Z" />
        <path d="M99 53 99 101 M34 72 66 55 Q79 50 88 57 M112 57 Q122 52 131 56 L156 68" />
      </g>
      <g className="pt-art-float">
        <rect x="150" y="14" width="74" height="92" rx="8" fill={PANEL} />
        {[34, 48, 62, 76].map((y, i) => (
          <path key={y} className="pt-art-write" style={{ '--i': i }} d={`M163 ${y}h${i % 2 ? 36 : 48}`} />
        ))}
      </g>
      <path className="pt-art-spark" fill="var(--amber)" stroke="none" d="M140 30 l3 8 8 3 -8 3 -3 8 -3 -8 -8 -3 8 -3z" />
      <path className="pt-art-flow" d="M104 48 Q124 26 148 40" strokeDasharray="3 6" />
    </>
  ),
  // Practice tests: a clipboard whose answers tick themselves.
  tests: (
    <>
      <g className="pt-art-draw">
        <rect x="74" y="16" width="92" height="118" rx="10" fill={PANEL} />
        <rect x="100" y="8" width="40" height="16" rx="5" fill={PANEL} />
      </g>
      {[46, 74, 102].map((y, i) => (
        <g key={y}>
          <rect x="88" y={y - 8} width="16" height="16" rx="4" />
          <path d={`M114 ${y}h${i === 1 ? 30 : 38}`} opacity=".7" />
          <path className="pt-art-tick" style={{ '--i': i }} stroke="var(--amber)" strokeWidth="2.4" d={`M91 ${y} l4 4 7-9`} />
        </g>
      ))}
      <circle className="pt-art-pulse" cx="190" cy="40" r="14" stroke="var(--amber)" />
      <text x="190" y="45" textAnchor="middle" fontSize="13" fill="var(--amber)" stroke="none" fontWeight="700">A+</text>
    </>
  ),
  // Find a tutor: a compass whose needle searches, then settles.
  find: (
    <>
      <g className="pt-art-draw">
        <circle cx="120" cy="72" r="56" fill={PANEL} />
        <circle cx="120" cy="72" r="44" strokeDasharray="2 6" opacity=".6" />
      </g>
      <g className="pt-art-needle">
        <path fill="var(--amber)" stroke="none" d="M120 32 128 72 120 76 112 72z" />
        <path fill="#c9cdd1" stroke="none" opacity=".6" d="M120 112 128 72 120 68 112 72z" />
      </g>
      <circle cx="120" cy="72" r="4" fill={PANEL} />
      <circle className="pt-art-pulse" cx="120" cy="72" r="64" opacity=".35" />
    </>
  ),
  // Sessions: a calendar with the booked slot glowing and a clock ticking.
  sessions: (
    <>
      <g className="pt-art-draw">
        <rect x="50" y="22" width="112" height="104" rx="10" fill={PANEL} />
        <path d="M50 46h112 M76 14v16 M136 14v16" />
      </g>
      {[0, 1, 2, 3].map((c) => [0, 1, 2].map((r) => (
        <rect key={`${c}${r}`} x={62 + c * 24} y={56 + r * 22} width="16" height="14" rx="3" opacity=".45" />
      )))}
      <rect className="pt-art-glow" x="110" y="78" width="16" height="14" rx="3" fill="var(--amber)" stroke="var(--amber)" />
      <g className="pt-art-float">
        <circle cx="186" cy="100" r="26" fill={PANEL} />
        <path className="pt-art-hand" d="M186 100v-16" stroke="var(--amber)" strokeWidth="2" />
        <path d="M186 100h10" />
      </g>
    </>
  ),
  // Tutor approvals: application cards with an approval stamp landing.
  approvals: (
    <>
      <g className="pt-art-draw">
        <rect x="62" y="38" width="104" height="80" rx="10" fill={PANEL} transform="rotate(-6 114 78)" opacity=".7" />
        <rect x="72" y="28" width="104" height="80" rx="10" fill={PANEL} />
        <circle cx="96" cy="54" r="11" />
        <path d="M114 50h44 M114 62h30 M86 82h76 M86 94h56" opacity=".7" />
      </g>
      <g className="pt-art-stamp">
        <circle cx="176" cy="104" r="22" fill="var(--amber)" stroke="none" />
        <path d="m166 104 7 7 13-15" stroke={PANEL} strokeWidth="3" />
      </g>
    </>
  ),
  // Pairing monitor: tutor and tutee linked, with messages travelling between them.
  pairings: (
    <>
      <g className="pt-art-draw">
        <circle cx="62" cy="62" r="18" fill={PANEL} />
        <path fill={PANEL} d="M30 116 Q34 86 62 86 Q90 86 94 116Z" />
        <circle cx="178" cy="62" r="18" fill={PANEL} />
        <path fill={PANEL} d="M146 116 Q150 86 178 86 Q206 86 210 116Z" />
      </g>
      <path d="M88 56 Q120 22 152 56" strokeDasharray="3 6" />
      <circle className="pt-art-travel" r="5" fill="var(--amber)" stroke="none" />
      <circle className="pt-art-travel is-back" r="3.5" fill="#c9cdd1" stroke="none" />
    </>
  ),
  // Tutor profile: a graduation cap with a swinging tassel.
  profile: (
    <>
      <g className="pt-art-draw">
        <path fill={PANEL} d="M120 26 214 62 120 98 26 62Z" />
        <path fill={PANEL} d="M68 78v28 Q120 128 172 106V78L120 98Z" />
      </g>
      <g className="pt-art-tassel">
        <path d="M120 62 186 74v34" stroke="var(--amber)" strokeWidth="2" />
        <rect x="181" y="106" width="10" height="16" rx="3" fill="var(--amber)" stroke="none" />
      </g>
      <circle cx="120" cy="62" r="4" fill="var(--amber)" stroke="none" />
    </>
  ),
  // Programme policy: sliders being tuned.
  admin: (
    <>
      <g className="pt-art-draw">
        <rect x="40" y="20" width="160" height="104" rx="12" fill={PANEL} />
      </g>
      {[46, 72, 98].map((y, i) => (
        <g key={y}>
          <path d={`M62 ${y}h116`} opacity=".5" />
          <circle className="pt-art-knob" style={{ '--i': i }} cx={[90, 140, 110][i]} cy={y} r="8" fill={i === 1 ? 'var(--amber)' : PANEL} stroke={i === 1 ? 'var(--amber)' : 'currentColor'} />
        </g>
      ))}
    </>
  ),
};

const ROUTE_ART = [
  ['/peer-tutor/advisor/material', 'material'],
  ['/peer-tutor/advisor/approvals', 'approvals'],
  ['/peer-tutor/advisor/pairings', 'pairings'],
  ['/peer-tutor/admin', 'admin'],
  ['/peer-tutor/tests', 'tests'],
  ['/peer-tutor/find', 'find'],
  ['/peer-tutor/sessions', 'sessions'],
];

function artFor(explicit) {
  if (explicit && ART[explicit]) return explicit;
  const path = typeof window !== 'undefined' ? window.location.pathname.toLowerCase() : '';
  return ROUTE_ART.find(([prefix]) => path.startsWith(prefix))?.[1] || 'profile';
}

export default function TutorHeader({ title, subtitle, art }) {
  const name = artFor(art);
  return (
    <header className="pt-header">
      <div className="pt-header-text">
        <p className="pt-kicker">Academic services / Peer tutoring</p>
        <h1>{title}</h1>
        <p className="pt-intro">{subtitle}</p>
      </div>
      <svg className={`pt-art pt-art-${name}`} viewBox="0 0 240 144" fill="none" stroke="currentColor"
        strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
        <ellipse cx="120" cy="128" rx="96" ry="10" fill="#000" opacity=".25" stroke="none" />
        {ART[name]}
      </svg>
    </header>
  );
}
