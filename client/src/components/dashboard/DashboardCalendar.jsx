import { useState } from 'react';
import { Link } from 'react-router-dom';
import './DashboardCalendar.css';
import { dateKey, dayClasses, termEvents } from './calendarDates';

const labels = ['Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
const format = (date, options) => date.toLocaleDateString('en-GB', { ...options, timeZone: 'UTC' });

export default function DashboardCalendar({ role, data }) {
  const { terms, schedule, scheduleTerm: term, summary, loading, errors } = data;
  const today = dateKey(new Date());
  const [choice, setChoice] = useState(null);
  const [monthOpen, setMonthOpen] = useState(false);
  const selected = choice || today;
  const date = new Date(selected + 'T12:00:00Z');
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth();
  const first = new Date(Date.UTC(year, month, 1));
  const days = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const offset = (first.getUTCDay() + 1) % 7;
  const events = termEvents(terms, role, summary);
  const entries = events.filter(e => e.date === selected);
  const classes = dayClasses(selected, schedule, term);
  const next = events.find(e => e.isDeadline && e.date >= today && (e.expires == null || e.expires >= Date.now()));
  const changeMonth = delta => setChoice(new Date(Date.UTC(year, month + delta, 1)).toISOString().slice(0, 10));

  const shiftWeek = delta => setChoice(new Date(date.getTime() + delta * 7 * 86400000).toISOString().slice(0, 10));
  const weekStart = date.getTime() - ((date.getUTCDay() + 1) % 7) * 86400000;
  const dates = Array.from({ length: monthOpen ? days : 7 }, (_, i) =>
    new Date(monthOpen ? Date.UTC(year, month, i + 1) : weekStart + i * 86400000).toISOString().slice(0, 10));

  return (
    <section className="academic-calendar" aria-label="Academic calendar">
      <div className="academic-month">
        <header>
          <div className="academic-month-title">
            <svg className="academic-dial" aria-hidden="true" viewBox="0 0 48 48">
              <circle cx="24" cy="24" r="21" fill="none" stroke="currentColor" />
              <circle cx="24" cy="24" r="16" fill="none" stroke="currentColor" strokeDasharray="1 3.2" />
              <g className="academic-hand" style={{ transform: `rotate(${(date.getUTCDate() - 1) * 360 / days}deg)` }}>
                <path d="M24 24V8" stroke="var(--amber)" strokeWidth="2" strokeLinecap="round" />
                <circle cx="24" cy="24" r="2.5" fill="var(--amber)" />
              </g>
            </svg>
            <h2><button className="academic-view" type="button" aria-expanded={monthOpen}
              aria-label={monthOpen ? 'Show selected week' : 'Show full month'} onClick={() => setMonthOpen(!monthOpen)}>
              {format(date, { month: 'long', year: 'numeric' })}<span aria-hidden="true">&#8964;</span>
            </button></h2>
          </div>
          <div className="academic-controls">
            <button className="academic-step" aria-label={monthOpen ? 'Previous month' : 'Previous week'} onClick={() => monthOpen ? changeMonth(-1) : shiftWeek(-1)}>‹</button>
            <button className="academic-today" onClick={() => setChoice(null)}>Today</button>
            <button className="academic-step" aria-label={monthOpen ? 'Next month' : 'Next week'} onClick={() => monthOpen ? changeMonth(1) : shiftWeek(1)}>›</button>
          </div>
        </header>
        <div className="academic-grid" data-month={monthOpen} role="group" aria-label="Choose a date">
          {monthOpen && labels.map(label => <span className="academic-weekday" key={label}>{label}</span>)}
          {dates.map((key, i) => {
            const dated = events.filter(e => e.date === key);
            const sessions = dayClasses(key, schedule, term);
            const marked = dated.length + sessions.length;
            return <button className="academic-day" key={key} style={monthOpen && i === 0 ? { gridColumnStart: offset + 1 } : undefined}
              aria-label={format(new Date(key + 'T12:00:00Z'), { dateStyle: 'full' }) + (marked ? `, ${marked} events` : '')}
              aria-current={key === today ? 'date' : undefined} aria-pressed={selected === key}
              onClick={() => setChoice(key)}>
              {!monthOpen && <small>{labels[i]}</small>}{Number(key.slice(-2))}{marked > 0 && <i className={dated.some(e => e.isDeadline) ? 'is-deadline' : ''} />}
            </button>;
          })}
        </div>
      </div>
      <div className="academic-agenda">
        <h3 aria-live="polite">{format(date, { weekday: 'long', day: 'numeric', month: 'short' })}</h3>
        {loading && <p role="status">Loading calendar…</p>}
        {errors.length > 0 && <p role="status">Could not load {errors.join(', ')}.</p>}
        {!loading && !errors.length && !entries.length && !classes.length && <p>No events scheduled.</p>}
        <ul key={selected}>
          {entries.map(e => <li key={e.id}><strong>{e.title}</strong><span>{[e.time, e.detail].filter(Boolean).join(' · ')}</span>
            {e.link && <Link to={e.link}>View open schedules</Link>}</li>)}
          {classes.map((s, i) => <li key={i}><details><summary>{s.courseName || s.courseCode}</summary>
            <span>{[s.courseCode, s.groupNumber && `Group ${s.groupNumber}`, s.instructor].filter(Boolean).join(' · ')}</span></details>
            <span>{s.startTime}–{s.endTime} · {[s.type, s.room].filter(Boolean).join(' · ')}</span></li>)}
        </ul>
        {next && <button className="academic-next" onClick={() => setChoice(next.date)}>
          <small>Next deadline</small><strong>{next.title}</strong>
          <span>{format(new Date(next.date + 'T12:00:00Z'), { day: 'numeric', month: 'short', year: 'numeric' })}</span>
        </button>}
      </div>
    </section>
  );
}

