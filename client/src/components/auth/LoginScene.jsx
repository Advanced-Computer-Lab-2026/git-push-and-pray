import { useCallback, useEffect, useRef, useState } from 'react';
import './LoginScene.css';

/*
  The login showcase: a living chronometer.
  - Outer tick ring and gold dashed ring counter-rotate slowly.
  - Sessions orbit the hub as coloured planets (lecture / tutorial / lab).
  - A sweeping hand lights each weekday node as it passes (12 s per turn,
    node i pulses at i * 2 s so the light and the hand stay in sync).
  - A glass "this week" card assembles its timetable and draws a
    "No clashes" check, then loops.
  Interactions (pointer + touch, simple and immediate):
  - Hovering the dial pauses it; hover a planet to highlight its orbit.
  - Hover/tap a weekday: it lights, the readout counts its classes, and the
    matching column lights in the "this week" card.
  - Click the Nazamly hub: the hand spins and a ripple rings out.
    Click elsewhere on the dial: a ripple from that spot.
  - Hover a timetable block to lift it; click the card to rebuild the week.
  Decorative only: the whole scene is aria-hidden (the page says the same in text).
*/

const CENTER = 300;
const DAYS = ['SAT', 'SUN', 'MON', 'TUE', 'WED', 'THU'];
const TICKS = Array.from({ length: 72 }, (_, index) => index);

const polar = (radius, degreesFromTop) => {
  const radians = (degreesFromTop * Math.PI) / 180;
  return {
    x: CENTER + radius * Math.sin(radians),
    y: CENTER - radius * Math.cos(radians),
  };
};

// Planets travel clockwise (cw) or counter-clockwise; the trail sits behind them.
// `rest` is where each planet sits when motion is reduced (a composed still frame).
const ORBITS = [
  { radius: 152, type: 'lecture', label: 'Lecture orbit', duration: 30, delay: -4, direction: 'cw', rest: 215 },
  { radius: 114, type: 'tutorial', label: 'Tutorial orbit', duration: 22, delay: -13, direction: 'ccw', rest: 115 },
  { radius: 78, type: 'lab', label: 'Lab orbit', duration: 16, delay: -7, direction: 'cw', rest: 320 },
];

const TRAIL_DEGREES = 46;

const WEEK_BLOCKS = [
  { col: 1, row: 1, type: 'lecture', code: 'CSEN 501' },
  { col: 2, row: 2, type: 'tutorial', code: 'MATH 501' },
  { col: 1, row: 3, type: 'lab', code: 'CSEN 501' },
  { col: 4, row: 1, type: 'lecture', code: 'CSEN 605' },
  { col: 3, row: 3, type: 'tutorial', code: 'CSEN 503' },
  { col: 5, row: 2, type: 'lecture', code: 'CSEN 502' },
  { col: 4, row: 4, type: 'lab', code: 'CSEN 605' },
];

// Day i on the dial is column i + 1 in the card.
const classesOnDay = (dayIndex) => WEEK_BLOCKS.filter((block) => block.col === dayIndex + 1).length;

const sweepEdge = polar(236, -42);

const isMouse = (event) => event.pointerType === 'mouse';

export default function LoginScene() {
  const stageRef = useRef(null);
  const dialRef = useRef(null);
  const cardRef = useRef(null);
  const svgRef = useRef(null);
  const nextId = useRef(0);

  const [activeDay, setActiveDay] = useState(null);
  const [activeOrbit, setActiveOrbit] = useState(null);
  const [ripples, setRipples] = useState([]);
  const [spinCount, setSpinCount] = useState(0);
  const [weekCycle, setWeekCycle] = useState(0);

  // Gentle pointer parallax: fine pointers only, never under reduced motion.
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || typeof window.matchMedia !== 'function') return undefined;
    const canHover = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!canHover || reduce) return undefined;

    let frame = 0;
    const handleMove = (event) => {
      const rect = stage.getBoundingClientRect();
      const dx = (event.clientX - rect.left) / rect.width - 0.5;
      const dy = (event.clientY - rect.top) / rect.height - 0.5;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (dialRef.current) dialRef.current.style.transform = `translate3d(${dx * -14}px, ${dy * -14}px, 0)`;
        if (cardRef.current) cardRef.current.style.transform = `translate3d(${dx * 18}px, ${dy * 18}px, 0)`;
      });
    };
    const handleLeave = () => {
      cancelAnimationFrame(frame);
      if (dialRef.current) dialRef.current.style.transform = '';
      if (cardRef.current) cardRef.current.style.transform = '';
    };

    stage.addEventListener('pointermove', handleMove);
    stage.addEventListener('pointerleave', handleLeave);
    return () => {
      cancelAnimationFrame(frame);
      stage.removeEventListener('pointermove', handleMove);
      stage.removeEventListener('pointerleave', handleLeave);
    };
  }, []);

  const addRipple = useCallback((x, y, size = 1) => {
    nextId.current += 1;
    const id = nextId.current;
    setRipples((list) => [...list.slice(-5), { id, x, y, size }]);
  }, []);

  const removeRipple = (id) => setRipples((list) => list.filter((ripple) => ripple.id !== id));

  // Click on the dial: a ripple where you clicked (SVG coordinates, parallax-aware).
  const handleDialClick = (event) => {
    const svg = svgRef.current;
    const ctm = svg?.getScreenCTM?.();
    if (!ctm) return;
    const point = svg.createSVGPoint();
    point.x = event.clientX;
    point.y = event.clientY;
    const local = point.matrixTransform(ctm.inverse());
    if (Math.hypot(local.x - CENTER, local.y - CENTER) <= 280) addRipple(local.x, local.y);
    setActiveDay(null);
  };

  const handleHubClick = (event) => {
    event.stopPropagation();
    setSpinCount((count) => count + 1);
    addRipple(CENTER, CENTER, 3);
  };

  let readout = null;
  if (activeDay != null) {
    const count = classesOnDay(activeDay);
    readout = `${DAYS[activeDay]} · ${count ? `${count} class${count === 1 ? '' : 'es'}` : 'free day'}`;
  } else if (activeOrbit != null) {
    readout = ORBITS[activeOrbit].label;
  }

  return (
    <div className="ls-stage" ref={stageRef} aria-hidden="true">
      <div className="ls-aurora ls-aurora-a" />
      <div className="ls-aurora ls-aurora-b" />

      <div className="ls-dial-wrap" ref={dialRef}>
        <svg
          ref={svgRef}
          className={`ls-dial ${activeDay != null ? 'has-day' : ''} ${activeOrbit != null ? 'has-orbit' : ''}`}
          viewBox="0 0 600 600"
          role="presentation"
          focusable="false"
          onClick={handleDialClick}
        >
          <defs>
            <radialGradient id="lsCore" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#5a616b" stopOpacity="0.34" />
              <stop offset="55%" stopColor="#3a4048" stopOpacity="0.12" />
              <stop offset="100%" stopColor="#111418" stopOpacity="0" />
            </radialGradient>
            <linearGradient id="lsSweep" gradientUnits="userSpaceOnUse" x1="300" y1="70" x2={sweepEdge.x} y2={sweepEdge.y + 40}>
              <stop offset="0%" stopColor="#f2a93b" stopOpacity="0.28" />
              <stop offset="100%" stopColor="#f2a93b" stopOpacity="0" />
            </linearGradient>
            <filter id="lsGlow" x="-200%" y="-200%" width="500%" height="500%">
              <feGaussianBlur stdDeviation="6" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          <circle cx={CENTER} cy={CENTER} r="290" fill="url(#lsCore)" />

          {/* Outer tick ring */}
          <g className="ls-spin ls-spin-ticks">
            {TICKS.map((index) => {
              const major = index % 6 === 0;
              return (
                <line
                  key={index}
                  x1={CENTER}
                  y1={major ? 22 : 29}
                  x2={CENTER}
                  y2="38"
                  className={major ? 'ls-tick is-major' : 'ls-tick'}
                  transform={`rotate(${index * 5} ${CENTER} ${CENTER})`}
                />
              );
            })}
          </g>

          {/* Gold dashed ring */}
          <g className="ls-spin ls-spin-gold">
            <circle cx={CENTER} cy={CENTER} r="248" className="ls-ring-gold" />
          </g>

          {/* Day ring */}
          <circle cx={CENTER} cy={CENTER} r="204" className="ls-ring" />

          {/* Sweep + hand: one turn every 12 s */}
          <g className="ls-spin ls-spin-hand">
            <path
              d={`M${CENTER} ${CENTER} L${CENTER} 64 A236 236 0 0 0 ${sweepEdge.x.toFixed(1)} ${sweepEdge.y.toFixed(1)} Z`}
              fill="url(#lsSweep)"
            />
            <line x1={CENTER} y1={CENTER} x2={CENTER} y2="66" className="ls-hand" />
          </g>

          {/* Orbits with planets */}
          {ORBITS.map(({ radius, type, duration, delay, direction, rest }, orbitIndex) => {
            const circumference = 2 * Math.PI * radius;
            const trail = (circumference * TRAIL_DEGREES) / 360;
            return (
              <g key={type} className={`ls-orbit-group ${activeOrbit === orbitIndex ? 'is-active' : ''}`}>
                <circle cx={CENTER} cy={CENTER} r={radius} className="ls-orbit" />
                <g
                  className={`ls-spin ls-planet-track is-${direction}`}
                  style={{ animationDuration: `${duration}s`, animationDelay: `${delay}s`, '--rest': `${rest}deg` }}
                >
                  <circle
                    cx={CENTER}
                    cy={CENTER}
                    r={radius}
                    className={`ls-trail is-${type}`}
                    strokeDasharray={`${trail} ${circumference}`}
                    transform={direction === 'cw' ? `rotate(${-TRAIL_DEGREES} ${CENTER} ${CENTER})` : undefined}
                  />
                  <g
                    className="ls-planet-hit-group"
                    onPointerEnter={() => setActiveOrbit(orbitIndex)}
                    onPointerLeave={(event) => { if (isMouse(event)) setActiveOrbit(null); }}
                    onClick={(event) => {
                      event.stopPropagation();
                      setActiveDay(null);
                      setActiveOrbit(orbitIndex);
                      addRipple(CENTER + radius, CENTER, 0.8);
                    }}
                  >
                    <circle cx={CENTER + radius} cy={CENTER} r="20" className="ls-hit" />
                    <circle cx={CENTER + radius} cy={CENTER} r="7.5" className={`ls-planet is-${type}`} filter="url(#lsGlow)" />
                  </g>
                </g>
              </g>
            );
          })}

          {/* Weekday nodes, lit by the sweep; hover/tap to inspect a day */}
          {DAYS.map((day, index) => {
            const node = polar(204, index * 60);
            const label = polar(176, index * 60);
            return (
              <g
                key={day}
                style={{ '--day': index }}
                className={`ls-day-group ${activeDay === index ? 'is-active' : ''}`}
                onPointerEnter={() => { setActiveOrbit(null); setActiveDay(index); }}
                onPointerLeave={(event) => { if (isMouse(event)) setActiveDay(null); }}
                onClick={(event) => {
                  event.stopPropagation();
                  setActiveOrbit(null);
                  setActiveDay(index);
                  addRipple(node.x, node.y, 0.8);
                }}
              >
                <circle cx={node.x} cy={node.y} r="26" className="ls-hit" />
                <circle cx={node.x} cy={node.y} r="16" className="ls-node-ripple" />
                <circle cx={node.x} cy={node.y} r="6" className="ls-node" />
                <circle cx={node.x} cy={node.y} r="6" className="ls-node-lit" />
                <circle cx={node.x} cy={node.y} r="11" className="ls-node-select" />
                <text x={label.x} y={label.y} className="ls-day" dominantBaseline="middle" textAnchor="middle">{day}</text>
              </g>
            );
          })}

          {/* Hub with the Nazamly clock mark: click to spin the hand */}
          <g className="ls-hub-group" onClick={handleHubClick}>
            <circle cx={CENTER} cy={CENTER} r="50" className="ls-hub" />
            <g className="ls-spin ls-spin-hub">
              <circle cx={CENTER} cy={CENTER} r="38" className="ls-hub-ring" />
            </g>
            <g key={spinCount} className={spinCount ? 'ls-mark-spin' : undefined}>
              <g className="ls-spin ls-spin-mark">
                <path d={`M${CENTER} ${CENTER} L${CENTER} 276`} className="ls-mark-hand" />
              </g>
            </g>
            <path d={`M${CENTER} ${CENTER} L318 312`} className="ls-mark-hand is-short" />
            <circle cx={CENTER} cy={CENTER} r="5.5" className="ls-mark-dot" />
          </g>

          {readout && (
            <g className="ls-readout" key={readout}>
              <rect x={CENTER - 82} y="364" width="164" height="30" rx="15" className="ls-readout-pill" />
              <text x={CENTER} y="380" className="ls-readout-text" textAnchor="middle" dominantBaseline="middle">{readout}</text>
            </g>
          )}

          {ripples.map((ripple) => (
            <circle
              key={ripple.id}
              cx={ripple.x}
              cy={ripple.y}
              r={30 * ripple.size}
              className="ls-ripple"
              onAnimationEnd={() => removeRipple(ripple.id)}
            />
          ))}
        </svg>

        <div className="ls-chip ls-chip-a">
          <span className="ls-chip-dot is-lecture" />
          <span>CSEN 501 · Lecture</span>
          <span className="ls-chip-room">H14</span>
        </div>
        <div className="ls-chip ls-chip-b">
          <span className="ls-chip-dot is-tutorial" />
          <span>MATH 501 · Tutorial</span>
          <span className="ls-chip-room">C3.104</span>
        </div>
      </div>

      <div className="ls-card" ref={cardRef}>
        <div
          className="ls-card-inner"
          onClick={() => setWeekCycle((cycle) => cycle + 1)}
          title="Rebuild the week"
        >
          <div className="ls-card-head">
            <span className="ls-card-title">This week</span>
            <span className="ls-card-term">Spring 2026</span>
          </div>
          <div className={`ls-week ${activeDay != null ? 'has-day' : ''} ${weekCycle ? 'is-rebuilt' : ''}`} key={weekCycle}>
            {['S', 'S', 'M', 'T', 'W', 'T'].map((letter, index) => (
              <span
                key={`${letter}-${index}`}
                className={`ls-week-day ${activeDay === index ? 'is-active' : ''}`}
                style={{ gridColumn: index + 1 }}
              >
                {letter}
              </span>
            ))}
            {Array.from({ length: 24 }, (_, index) => (
              <span
                key={`cell-${index}`}
                className={`ls-week-cell ${activeDay === index % 6 ? 'is-active' : ''}`}
                style={{ gridColumn: (index % 6) + 1, gridRow: Math.floor(index / 6) + 2 }}
              />
            ))}
            {WEEK_BLOCKS.map((block, index) => (
              <span
                key={`${block.code}-${block.col}-${block.row}`}
                className={`ls-week-block is-${block.type} ${activeDay != null && activeDay !== block.col - 1 ? 'is-dim' : ''}`}
                style={{ gridColumn: block.col, gridRow: block.row + 1, '--i': index }}
                title={block.code}
              >
                {block.code.split(' ')[1]}
              </span>
            ))}
          </div>
          <div className="ls-card-foot">
            <span className="ls-check">
              <svg viewBox="0 0 24 24" width="16" height="16" key={weekCycle}>
                <circle cx="12" cy="12" r="10" className="ls-check-ring" />
                <path d="M7.5 12.5 10.5 15.5 16.5 9" className="ls-check-path" />
              </svg>
              No clashes
            </span>
            <span className="ls-card-hours">18 CH</span>
          </div>
        </div>
      </div>
    </div>
  );
}
