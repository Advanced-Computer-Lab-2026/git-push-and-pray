import { useEffect, useRef } from 'react';
import './LoginScene.css';

/*
  The login showcase: a living chronometer.
  - Outer tick ring and gold dashed ring counter-rotate slowly.
  - Sessions orbit the hub as coloured planets (lecture / tutorial / lab).
  - A sweeping hand lights each weekday node as it passes (12 s per turn,
    node i pulses at i * 2 s so the light and the hand stay in sync).
  - A glass "this week" card assembles its timetable and draws a
    "No clashes" check, then loops.
  Decorative only: the whole scene is aria-hidden.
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
  { radius: 152, type: 'lecture', duration: 30, delay: -4, direction: 'cw', rest: 215 },
  { radius: 114, type: 'tutorial', duration: 22, delay: -13, direction: 'ccw', rest: 115 },
  { radius: 78, type: 'lab', duration: 16, delay: -7, direction: 'cw', rest: 320 },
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

const sweepEdge = polar(236, -42);

export default function LoginScene() {
  const stageRef = useRef(null);
  const dialRef = useRef(null);
  const cardRef = useRef(null);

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

  return (
    <div className="ls-stage" ref={stageRef} aria-hidden="true">
      <div className="ls-aurora ls-aurora-a" />
      <div className="ls-aurora ls-aurora-b" />

      <div className="ls-dial-wrap" ref={dialRef}>
        <svg className="ls-dial" viewBox="0 0 600 600" role="presentation" focusable="false">
          <defs>
            <radialGradient id="lsCore" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#2563eb" stopOpacity="0.34" />
              <stop offset="55%" stopColor="#1e3a8a" stopOpacity="0.12" />
              <stop offset="100%" stopColor="#070d1e" stopOpacity="0" />
            </radialGradient>
            <linearGradient id="lsSweep" gradientUnits="userSpaceOnUse" x1="300" y1="70" x2={sweepEdge.x} y2={sweepEdge.y + 40}>
              <stop offset="0%" stopColor="#fbbf24" stopOpacity="0.32" />
              <stop offset="100%" stopColor="#fbbf24" stopOpacity="0" />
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

          {/* Weekday nodes, lit by the sweep */}
          {DAYS.map((day, index) => {
            const node = polar(204, index * 60);
            const label = polar(176, index * 60);
            return (
              <g key={day} style={{ '--day': index }}>
                <circle cx={node.x} cy={node.y} r="16" className="ls-node-ripple" />
                <circle cx={node.x} cy={node.y} r="6" className="ls-node" />
                <circle cx={node.x} cy={node.y} r="6" className="ls-node-lit" />
                <text x={label.x} y={label.y} className="ls-day" dominantBaseline="middle" textAnchor="middle">{day}</text>
              </g>
            );
          })}

          {/* Orbits with planets */}
          {ORBITS.map(({ radius, type, duration, delay, direction, rest }) => {
            const circumference = 2 * Math.PI * radius;
            const trail = (circumference * TRAIL_DEGREES) / 360;
            return (
              <g key={type}>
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
                  <circle cx={CENTER + radius} cy={CENTER} r="7.5" className={`ls-planet is-${type}`} filter="url(#lsGlow)" />
                </g>
              </g>
            );
          })}

          {/* Hub with the KRONO mark */}
          <circle cx={CENTER} cy={CENTER} r="50" className="ls-hub" />
          <g className="ls-spin ls-spin-hub">
            <circle cx={CENTER} cy={CENTER} r="38" className="ls-hub-ring" />
          </g>
          <g className="ls-spin ls-spin-mark">
            <path d={`M${CENTER} ${CENTER} L${CENTER} 276`} className="ls-mark-hand" />
          </g>
          <path d={`M${CENTER} ${CENTER} L318 312`} className="ls-mark-hand is-short" />
          <circle cx={CENTER} cy={CENTER} r="5.5" className="ls-mark-dot" />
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
        <div className="ls-card-inner">
          <div className="ls-card-head">
            <span className="ls-card-title">This week</span>
            <span className="ls-card-term">Spring 2026</span>
          </div>
          <div className="ls-week">
            {['S', 'S', 'M', 'T', 'W', 'T'].map((letter, index) => (
              <span key={`${letter}-${index}`} className="ls-week-day" style={{ gridColumn: index + 1 }}>{letter}</span>
            ))}
            {Array.from({ length: 24 }, (_, index) => (
              <span
                key={`cell-${index}`}
                className="ls-week-cell"
                style={{ gridColumn: (index % 6) + 1, gridRow: Math.floor(index / 6) + 2 }}
              />
            ))}
            {WEEK_BLOCKS.map((block, index) => (
              <span
                key={`${block.code}-${block.col}-${block.row}`}
                className={`ls-week-block is-${block.type}`}
                style={{ gridColumn: block.col, gridRow: block.row + 1, '--i': index }}
              >
                {block.code.split(' ')[1]}
              </span>
            ))}
          </div>
          <div className="ls-card-foot">
            <span className="ls-check">
              <svg viewBox="0 0 24 24" width="16" height="16">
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
