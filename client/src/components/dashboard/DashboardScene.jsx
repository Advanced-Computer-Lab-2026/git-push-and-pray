import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { sessionKey, toMinutes } from './time';
import { getNavLinkIcon } from '../layout/navIcons';
import './DashboardScene.css';

/*
  Role scenes for the dashboard hero.
  - day:           students. Today as an arc, real sessions on it, the sun at "now".
                   Hover/tap a session to read it; linked both ways with the Today list.
  - constellation: advisors. Advisees orbit the advisor; hovering pauses the orbits,
                   hovering an advisee highlights its orbit, clicks send ripples.
  - radar:         coordinators. Click/tap drops a sonar ping; blips answer the pointer.
  - pulse:         administrators. Hover a lane to focus it; click a lane (or the hub)
                   to send a surge.
  The scenes stay aria-hidden: they are pointer/touch enhancements, and everything they
  show is available as text elsewhere on the dashboard. Motion is transform/opacity plus
  SMIL animateMotion for the orbits, which is skipped under prefers-reduced-motion.
*/

const W = 440;
const H = 250;

function usePrefersReducedMotion() {
  const query = '(prefers-reduced-motion: reduce)';
  const [reduce, setReduce] = useState(
    () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(query).matches,
  );
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return undefined;
    const media = window.matchMedia(query);
    const update = () => setReduce(media.matches);
    media.addEventListener?.('change', update);
    return () => media.removeEventListener?.('change', update);
  }, []);
  return reduce;
}

// One-shot effects (ripples, pings, surges): added on click, removed when their animation ends.
function useBursts(limit = 6) {
  const [bursts, setBursts] = useState([]);
  const nextId = useRef(0);
  const add = useCallback((burst) => {
    nextId.current += 1;
    const id = nextId.current;
    setBursts((list) => [...list.slice(-(limit - 1)), { ...burst, id }]);
  }, [limit]);
  const remove = useCallback((id) => setBursts((list) => list.filter((burst) => burst.id !== id)), []);
  return [bursts, add, remove];
}

// Screen coordinates -> SVG user units (accounts for scaling of the responsive SVG).
const toSvgPoint = (svg, event) => {
  if (!svg?.createSVGPoint || !svg.getScreenCTM) return null;
  const ctm = svg.getScreenCTM();
  if (!ctm) return null;
  const point = svg.createSVGPoint();
  point.x = event.clientX;
  point.y = event.clientY;
  return point.matrixTransform(ctm.inverse());
};

// Mouse hover ends on leave; a touch "hover" stays until the next tap elsewhere.
const isMouse = (event) => event.pointerType === 'mouse';

// Deterministic star field (same on every render, no layout shift).
const STARS = Array.from({ length: 22 }, (_, index) => ({
  x: (index * 97 + 31) % W,
  y: (index * 53 + 17) % (H - 40),
  r: index % 5 === 0 ? 1.6 : 1,
  delay: (index % 7) * 0.6,
}));

function Stars() {
  return (
    <g className="ds-stars">
      {STARS.map((star, index) => (
        <circle key={index} cx={star.x} cy={star.y} r={star.r} style={{ animationDelay: `${star.delay}s` }} />
      ))}
    </g>
  );
}

/* ---------------------------------------------------------------- day */

const typeLabel = (type) => (type ? `${type.charAt(0).toUpperCase()}${type.slice(1)}` : '');

const clockText = (minutes) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

function DayScene({ sessions = [], now, activeKey, onActiveChange }) {
  const svgRef = useRef(null);
  // Minutes under the pointer while scrubbing along the arc (null = not scrubbing).
  const [scrub, setScrub] = useState(null);
  const cx = W / 2;
  const cy = 222;
  const r = 178;
  const timed = sessions
    .map((session) => ({ ...session, key: sessionKey(session), start: toMinutes(session.startTime), end: toMinutes(session.endTime) }))
    .filter((session) => session.start != null && session.end != null && session.end > session.start);
  const earliest = Math.min(8 * 60, ...timed.map((session) => Math.floor(session.start / 60) * 60));
  const latest = Math.max(18 * 60, ...timed.map((session) => Math.ceil(session.end / 60) * 60));
  const span = latest - earliest;

  const point = (minutes, radius = r) => {
    const clamped = Math.min(Math.max(minutes, earliest), latest);
    const angle = Math.PI * (1 - (clamped - earliest) / span);
    return { x: cx + radius * Math.cos(angle), y: cy - radius * Math.sin(angle) };
  };
  const arc = (from, to, radius = r) => {
    const a = point(from, radius);
    const b = point(to, radius);
    return `M${a.x.toFixed(1)} ${a.y.toFixed(1)} A${radius} ${radius} 0 0 1 ${b.x.toFixed(1)} ${b.y.toFixed(1)}`;
  };

  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const inDay = nowMinutes >= earliest && nowMinutes <= latest;
  const sun = point(nowMinutes);
  const hours = [];
  for (let minutes = earliest; minutes <= latest; minutes += 60) hours.push(minutes);
  const active = timed.find((session) => session.key === activeKey);
  const clock = now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

  const select = (key) => onActiveChange?.(key);

  // Pointer position -> time of day along the arc (left = earliest, right = latest).
  const minutesAt = (event) => {
    const point = toSvgPoint(svgRef.current, event);
    if (!point) return null;
    let angle = Math.atan2(cy - point.y, point.x - cx);
    if (angle < 0) angle = point.x < cx ? Math.PI : 0;
    return Math.round(earliest + (1 - angle / Math.PI) * span);
  };

  const scrubTo = (event) => {
    const minutes = minutesAt(event);
    if (minutes == null) return;
    setScrub(minutes);
    const hit = timed.find((session) => session.start <= minutes && minutes < session.end);
    select(hit ? hit.key : null);
  };

  const clearScrub = () => {
    setScrub(null);
    select(null);
  };

  const scrubHit = scrub != null ? timed.find((session) => session.start <= scrub && scrub < session.end) : null;
  const ghost = scrub != null ? point(scrub) : null;

  return (
    <svg
      ref={svgRef}
      viewBox={`0 0 ${W} ${H}`}
      className={`ds-svg ${active ? 'has-active' : ''} ${scrub != null ? 'is-scrubbing' : ''}`}
      onClick={clearScrub}
    >
      <defs>
        <linearGradient id="dsElapsed" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#f2a93b" stopOpacity="0.15" />
          <stop offset="100%" stopColor="#f2a93b" stopOpacity="0.95" />
        </linearGradient>
        <radialGradient id="dsSun">
          <stop offset="0%" stopColor="#f7c97a" />
          <stop offset="100%" stopColor="#f2a93b" stopOpacity="0" />
        </radialGradient>
      </defs>
      <Stars />
      <g className="ds-spin ds-spin-slow">
        <circle cx={cx} cy={cy} r="118" className="ds-ring-dashed" />
      </g>
      <line x1="18" y1={cy} x2={W - 18} y2={cy} className="ds-horizon" />

      {hours.map((minutes) => {
        const outer = point(minutes, r + 22);
        const inner = point(minutes, r + 14);
        const label = point(minutes, r - 30);
        const hour = minutes / 60;
        return (
          <g key={minutes}>
            <line x1={inner.x} y1={inner.y} x2={outer.x} y2={outer.y} className="ds-hour-tick" />
            {hour % 2 === 0 && (
              <text x={label.x} y={label.y} className="ds-hour-label" textAnchor="middle" dominantBaseline="middle">
                {String(hour).padStart(2, '0')}
              </text>
            )}
          </g>
        );
      })}

      <path d={arc(earliest, latest)} className="ds-track ds-draw" pathLength="1" />
      {inDay && nowMinutes > earliest && (
        <path d={arc(earliest, nowMinutes)} className="ds-elapsed ds-draw" pathLength="1" stroke="url(#dsElapsed)" />
      )}

      {timed.map((session, index) => (
        <g
          key={session.key}
          className={`ds-session-group ${session.key === activeKey ? 'is-active' : ''}`}
        >
          <path
            d={arc(session.start, session.end)}
            className={`ds-session is-${String(session.type || 'lecture').toLowerCase()} ${session.end <= nowMinutes ? 'is-past' : ''}`}
            pathLength="1"
            style={{ animationDelay: `${600 + index * 120}ms` }}
          />
        </g>
      ))}

      <g className={`ds-sun ${inDay ? '' : 'is-off-hours'}`} transform={`translate(${sun.x.toFixed(1)} ${sun.y.toFixed(1)})`}>
        <circle r="30" fill="url(#dsSun)" className="ds-sun-glow" />
        <circle r="9" className="ds-sun-core" />
      </g>

      {/* Scrub: slide (or drag on touch) along the arc to explore the day. */}
      {ghost && (
        <g className="ds-ghost" transform={`translate(${ghost.x.toFixed(1)} ${ghost.y.toFixed(1)})`}>
          <circle r="13" className="ds-ghost-ring" />
          <circle r="3.5" className="ds-ghost-dot" />
        </g>
      )}
      <path
        d={arc(earliest, latest)}
        className="ds-scrub-hit"
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture?.(event.pointerId);
          scrubTo(event);
        }}
        onPointerMove={scrubTo}
        onPointerLeave={(event) => { if (isMouse(event)) clearScrub(); }}
        onClick={(event) => event.stopPropagation()}
      />

      {/* Readout: the scrubbed time, else the selected session, else the current time. */}
      <g className="ds-readout" key={scrub != null ? `scrub-${scrubHit?.key || 'free'}` : active ? active.key : 'now'}>
        {scrub != null ? (
          <>
            <text x={cx} y={cy - 58} className="ds-readout-title" textAnchor="middle">{clockText(scrub)}</text>
            <text x={cx} y={cy - 36} className="ds-readout-sub" textAnchor="middle">
              {scrubHit
                ? [scrubHit.courseCode, typeLabel(scrubHit.type), scrubHit.room].filter(Boolean).join(' · ')
                : 'Free'}
            </text>
          </>
        ) : active ? (
          <>
            <text x={cx} y={cy - 58} className="ds-readout-title" textAnchor="middle">{active.courseCode}</text>
            <text x={cx} y={cy - 36} className="ds-readout-sub" textAnchor="middle">
              {[typeLabel(active.type), `${active.startTime}–${active.endTime}`, active.room].filter(Boolean).join(' · ')}
            </text>
          </>
        ) : (
          <>
            <text x={cx} y={cy - 58} className="ds-readout-title" textAnchor="middle">{clock}</text>
            <text x={cx} y={cy - 36} className="ds-readout-sub" textAnchor="middle">
              Slide along the arc to explore your day
            </text>
          </>
        )}
      </g>
    </svg>
  );
}

/* ------------------------------------------------------ constellation */

const ORBITS = [
  { rx: 92, ry: 34, dur: 16, nodes: [{ begin: 0, tone: 'blue' }, { begin: -8, tone: 'green' }] },
  { rx: 150, ry: 56, dur: 24, nodes: [{ begin: -3, tone: 'amber' }, { begin: -11, tone: 'blue' }, { begin: -19, tone: 'cyan' }] },
  { rx: 204, ry: 80, dur: 34, nodes: [{ begin: -6, tone: 'green' }, { begin: -23, tone: 'amber' }] },
];

function ConstellationScene({ reduce }) {
  const svgRef = useRef(null);
  const [hoverOrbit, setHoverOrbit] = useState(null);
  const [bursts, addBurst, removeBurst] = useBursts();
  const cx = W / 2;
  const cy = 128;
  const ellipse = (rx, ry) => `M${cx - rx} ${cy} a${rx} ${ry} 0 1 0 ${2 * rx} 0 a${rx} ${ry} 0 1 0 ${-2 * rx} 0`;

  // Pausing the orbits while the pointer is over the scene makes advisees easy to catch.
  const pause = (event) => { if (isMouse(event)) svgRef.current?.pauseAnimations?.(); };
  const resume = (event) => {
    if (isMouse(event)) svgRef.current?.unpauseAnimations?.();
    setHoverOrbit(null);
  };

  const rippleAt = (event, tone, size) => {
    event.stopPropagation();
    const point = toSvgPoint(svgRef.current, event);
    if (point) addBurst({ x: point.x, y: point.y, tone, size });
  };

  return (
    <svg
      ref={svgRef}
      viewBox={`0 0 ${W} ${H}`}
      className="ds-svg"
      onPointerEnter={pause}
      onPointerLeave={resume}
    >
      <defs>
        <radialGradient id="dsCore">
          <stop offset="0%" stopColor="#5a616b" />
          <stop offset="100%" stopColor="#3a4048" />
        </radialGradient>
      </defs>
      <Stars />
      <g transform={`rotate(-10 ${cx} ${cy})`}>
        {ORBITS.map((orbit, orbitIndex) => (
          <g key={orbit.rx} className={`ds-orbit-group ${hoverOrbit === orbitIndex ? 'is-active' : ''} ${hoverOrbit != null && hoverOrbit !== orbitIndex ? 'is-dim' : ''}`}>
            <path d={ellipse(orbit.rx, orbit.ry)} className="ds-orbit" />
            {orbit.nodes.map((node, nodeIndex) => {
              // Static position under reduced motion: spread nodes around the ellipse.
              const angle = ((nodeIndex + 1) / (orbit.nodes.length + 1)) * Math.PI * 2 + orbitIndex;
              const staticX = cx + orbit.rx * Math.cos(angle);
              const staticY = cy + orbit.ry * Math.sin(angle);
              return (
                <g
                  key={`${orbit.rx}-${nodeIndex}`}
                  className={`ds-node is-${node.tone}`}
                  transform={reduce ? `translate(${staticX} ${staticY})` : undefined}
                  onPointerEnter={() => setHoverOrbit(orbitIndex)}
                  onPointerLeave={(event) => { if (isMouse(event)) setHoverOrbit(null); }}
                  onClick={(event) => { setHoverOrbit(orbitIndex); rippleAt(event, node.tone, 1); }}
                >
                  <circle r="16" className="ds-node-hit" />
                  <circle r="11" className="ds-node-halo" />
                  <circle r="5.5" className="ds-node-core" />
                  {!reduce && (
                    <animateMotion dur={`${orbit.dur}s`} begin={`${node.begin}s`} repeatCount="indefinite" path={ellipse(orbit.rx, orbit.ry)} />
                  )}
                </g>
              );
            })}
          </g>
        ))}
      </g>
      <circle cx={cx} cy={cy} r="44" className="ds-ripple" />
      <circle cx={cx} cy={cy} r="44" className="ds-ripple is-late" />
      <g
        className="ds-core-group"
        onClick={(event) => {
          event.stopPropagation();
          addBurst({ x: cx, y: cy, tone: 'blue', size: 3 });
        }}
      >
        <circle cx={cx} cy={cy} r="27" fill="url(#dsCore)" className="ds-core" />
        <g transform={`translate(${cx - 10} ${cy - 11})`} className="ds-core-icon">
          <circle cx="10" cy="7" r="4.5" />
          <path d="M2 21c0-4.4 3.6-7 8-7s8 2.6 8 7" />
        </g>
      </g>
      {bursts.map((burst) => (
        <circle
          key={burst.id}
          cx={burst.x}
          cy={burst.y}
          r={18 * burst.size}
          className={`ds-burst is-${burst.tone}`}
          onAnimationEnd={() => removeBurst(burst.id)}
        />
      ))}
    </svg>
  );
}

/* --------------------------------------------------------------- radar */

const RADAR_ACTIONS = [
  { angle: 0, radius: 92, x: 50, y: 14, tone: 'amber', position: 'top' },
  { angle: 90, radius: 92, x: 70, y: 50, tone: 'blue', position: 'right' },
  { angle: 180, radius: 92, x: 50, y: 86, tone: 'green', position: 'bottom' },
  { angle: 270, radius: 92, x: 30, y: 50, tone: 'rose', position: 'left' },
];
const SWEEP_SECONDS = 8;

function RadarScene({ actions = [] }) {
  const cx = W / 2;
  const cy = 125;
  const polar = (radius, degrees) => {
    const radians = (degrees * Math.PI) / 180;
    return { x: cx + radius * Math.sin(radians), y: cy - radius * Math.cos(radians) };
  };
  const edge = polar(116, -50);

  return (
    <>
      <svg viewBox={`0 0 ${W} ${H}`} className="ds-svg is-radar" aria-hidden="true">
        <defs>
          <linearGradient id="dsRadarSweep" gradientUnits="userSpaceOnUse" x1={cx} y1={cy - 116} x2={edge.x} y2={edge.y + 30}>
            <stop offset="0%" stopColor="#d9dde2" stopOpacity="0.32" />
            <stop offset="100%" stopColor="#d9dde2" stopOpacity="0" />
          </linearGradient>
        </defs>
        <Stars />
        <circle cx={cx} cy={cy} r="118" className="ds-radar-scope" />
        {[38, 76, 116].map((radius) => (
          <circle key={radius} cx={cx} cy={cy} r={radius} className="ds-radar-ring" />
        ))}
        <g className="ds-spin ds-spin-ticks">
          {Array.from({ length: 48 }, (_, index) => {
            const a = polar(116, index * 7.5);
            const b = polar(index % 4 === 0 ? 106 : 111, index * 7.5);
            return <line key={index} x1={a.x} y1={a.y} x2={b.x} y2={b.y} className="ds-radar-tick" />;
          })}
        </g>
        <g className="ds-spin ds-spin-sweep" style={{ animationDuration: `${SWEEP_SECONDS}s` }}>
          <path d={`M${cx} ${cy} L${cx} ${cy - 116} A116 116 0 0 0 ${edge.x.toFixed(1)} ${edge.y.toFixed(1)} Z`} fill="url(#dsRadarSweep)" />
          <line x1={cx} y1={cy} x2={cx} y2={cy - 116} className="ds-radar-beam" />
        </g>
        {RADAR_ACTIONS.map((node, index) => {
          const position = polar(node.radius, node.angle);
          const delay = `${(node.angle / 360) * SWEEP_SECONDS}s`;
          return (
            <g key={node.angle} transform={`translate(${position.x.toFixed(1)} ${position.y.toFixed(1)})`} className={`ds-blip is-${node.tone}`}>
              <circle r="13" className="ds-blip-ring" style={{ animationDelay: delay, animationDuration: `${SWEEP_SECONDS}s` }} />
              <circle r="4.5" className="ds-blip-core" style={{ animationDelay: delay, animationDuration: `${SWEEP_SECONDS}s` }} />
              <circle r="2" className="ds-radar-action-center" style={{ animationDelay: `${-index * 0.7}s` }} />
            </g>
          );
        })}
        <circle cx={cx} cy={cy} r="6" className="ds-radar-hub" />
      </svg>
      {actions.length > 0 && (
        <nav className="ds-radar-actions" aria-label="Coordinator review actions">
          {actions.map((action, index) => {
            const node = RADAR_ACTIONS[index];
            if (!node) return null;
            return (
              <Link
                key={action.to}
                to={action.to}
                className="ds-radar-action"
                aria-label={action.label}
                data-position={node.position}
                style={{
                  '--action-x': `${node.x}%`,
                  '--action-y': `${node.y}%`,
                  animationDelay: `${70 + index * 65}ms`,
                }}
              >
                <span className="ds-radar-action-icon" aria-hidden="true">{getNavLinkIcon(action.to, action.label)}</span>
                <span className="ds-radar-action-label" aria-hidden="true">{action.label}</span>
              </Link>
            );
          })}
        </nav>
      )}
    </>
  );
}

/* --------------------------------------------------------------- pulse */

const LANES = [
  { y: 52, label: 'Students', tone: 'blue' },
  { y: 125, label: 'Schedules', tone: 'amber' },
  { y: 198, label: 'Catalogue', tone: 'green' },
];

function PulseScene() {
  const [activeLane, setActiveLane] = useState(null);
  const [surges, addSurge, removeSurge] = useBursts(9);
  const hub = { x: 214, y: 125 };
  const input = { x: 56, y: 125 };
  const laneX = 352;
  const inputPath = `M${input.x + 14} ${input.y} L${hub.x - 34} ${hub.y}`;
  const lanePath = (y) => `M${hub.x + 34} ${hub.y} C${hub.x + 90} ${hub.y}, ${laneX - 70} ${y}, ${laneX - 14} ${y}`;

  const surgeAll = (event) => {
    event.stopPropagation();
    addSurge({ d: inputPath, tone: 'amber' });
    LANES.forEach((lane, index) => addSurge({ d: lanePath(lane.y), tone: lane.tone, delay: 280 + index * 90 }));
  };

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className={`ds-svg ${activeLane != null ? 'has-active-lane' : ''}`}>
      <Stars />
      <path d={inputPath} className="ds-wire" />
      <path d={inputPath} className="ds-wire-pulse" pathLength="100" />
      {LANES.map((lane, index) => (
        <g
          key={lane.label}
          className={`ds-lane ${activeLane === index ? 'is-active' : ''}`}
          onPointerEnter={() => setActiveLane(index)}
          onPointerLeave={(event) => { if (isMouse(event)) setActiveLane(null); }}
          onClick={(event) => {
            event.stopPropagation();
            setActiveLane(index);
            addSurge({ d: lanePath(lane.y), tone: lane.tone });
          }}
        >
          <path d={lanePath(lane.y)} className="ds-wire" />
          <path d={lanePath(lane.y)} className="ds-wire-hit" />
          <path
            d={lanePath(lane.y)}
            className={`ds-wire-pulse is-${lane.tone}`}
            pathLength="100"
            style={{ animationDelay: `${0.9 + index * 0.35}s` }}
          />
          <rect x={laneX - 20} y={lane.y - 20} width="110" height="40" rx="12" className="ds-lane-hit" />
          <circle cx={laneX} cy={lane.y} r="13" className={`ds-lane-node is-${lane.tone}`} />
          <circle cx={laneX} cy={lane.y} r="13" className={`ds-lane-ping is-${lane.tone}`} style={{ animationDelay: `${1.7 + index * 0.35}s` }} />
          <text x={laneX + 22} y={lane.y} className="ds-lane-label" dominantBaseline="middle">{lane.label}</text>
        </g>
      ))}
      {surges.map((surge) => (
        <path
          key={surge.id}
          d={surge.d}
          pathLength="100"
          className={`ds-surge is-${surge.tone}`}
          style={surge.delay ? { animationDelay: `${surge.delay}ms` } : undefined}
          onAnimationEnd={() => removeSurge(surge.id)}
        />
      ))}
      <circle cx={input.x} cy={input.y} r="14" className="ds-input-node" />
      <g className="ds-hub-group" onClick={surgeAll}>
        <rect x={hub.x - 34} y={hub.y - 34} width="68" height="68" rx="18" className="ds-hub" />
        <g className="ds-spin ds-spin-hub" style={{ transformOrigin: `${hub.x}px ${hub.y}px` }}>
          <circle cx={hub.x} cy={hub.y} r="22" className="ds-hub-ring" />
        </g>
        <path d={`M${hub.x} ${hub.y} L${hub.x} ${hub.y - 13}`} className="ds-hub-hand ds-spin ds-spin-hand" style={{ transformOrigin: `${hub.x}px ${hub.y}px` }} />
        <circle cx={hub.x} cy={hub.y} r="3.5" className="ds-hub-dot" />
      </g>
    </svg>
  );
}

export default function DashboardScene({ variant = 'day', sessions, now, activeKey, onActiveChange, actions = [] }) {
  const reduce = usePrefersReducedMotion();
  return (
    <div className={`ds-stage is-${variant}`} aria-hidden={variant !== 'radar' || actions.length === 0}>
      {variant === 'day' && (
        <DayScene sessions={sessions} now={now || new Date()} activeKey={activeKey} onActiveChange={onActiveChange} />
      )}
      {variant === 'constellation' && <ConstellationScene reduce={reduce} />}
      {variant === 'radar' && <RadarScene actions={actions} />}
      {variant === 'pulse' && <PulseScene />}
    </div>
  );
}
