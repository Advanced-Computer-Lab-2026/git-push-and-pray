import { useState } from 'react';
import { Link } from 'react-router-dom';
import './DashboardCalendar.css';
import { dateKey, dayClasses, termEvents } from './calendarDates';
import LoadingState from '../common/LoadingState';

const labels = ['Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
const format = (date, options) => date.toLocaleDateString('en-GB', { ...options, timeZone: 'UTC' });
const MAX_VISIBLE_AGENDA_ITEMS = 3;

function AgendaItems({ items, selected, dateLabel }) {
  const [expanded, setExpanded] = useState(false);
  const listId = `academic-agenda-items-${selected}`;
  const visibleItems = expanded ? items : items.slice(0, MAX_VISIBLE_AGENDA_ITEMS);

  return (
    <>
      <ul
        key={selected}
        id={listId}
        className={expanded ? 'is-expanded' : ''}
        aria-label={`Events for ${dateLabel}`}
        tabIndex={expanded ? 0 : undefined}
      >
        {visibleItems.map(({ key, event, session }) => event ? (
          <li key={key}>
            <strong>{event.title}</strong>
            <span>{[event.time, event.detail].filter(Boolean).join(' · ')}</span>
            {event.link && <Link to={event.link}>View open schedules</Link>}
          </li>
        ) : (
          <li key={key}>
            <details>
              <summary>{session.courseName || session.courseCode}</summary>
              <span>{[session.courseCode, session.groupNumber && `Group ${session.groupNumber}`, session.instructor].filter(Boolean).join(' · ')}</span>
            </details>
            <span>{session.startTime}–{session.endTime} · {[session.type, session.room].filter(Boolean).join(' · ')}</span>
          </li>
        ))}
      </ul>
      {items.length > MAX_VISIBLE_AGENDA_ITEMS && (
        <button
          type="button"
          className="academic-agenda-toggle"
          aria-controls={listId}
          aria-expanded={expanded}
          onClick={() => setExpanded(value => !value)}
        >
          {expanded ? 'Show fewer' : `View all ${items.length} events`}
        </button>
      )}
    </>
  );
}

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
  const selectedDay = (date.getUTCDay() + 1) % 7;
  const nextDate = new Date(date.getTime() + 86400000);
  const events = termEvents(terms, role, summary);
  const entries = events.filter(e => e.date === selected);
  const classes = dayClasses(selected, schedule, term);
  const agendaItems = [
    ...entries.filter(event => event.isDeadline).map(event => ({ key: event.id, event })),
    ...classes.map((session, index) => ({ key: `class-${index}`, session })),
    ...entries.filter(event => !event.isDeadline).map(event => ({ key: event.id, event })),
  ];
  const next = events.find(e => e.isDeadline && e.date >= today && (e.expires == null || e.expires >= Date.now()));
  const changeMonth = delta => setChoice(new Date(Date.UTC(year, month + delta, 1)).toISOString().slice(0, 10));

  const shift = delta => setChoice(new Date(date.getTime() + delta * 86400000).toISOString().slice(0, 10));
  const shiftWeek = delta => shift(delta * 7);
  const weekStart = date.getTime() - ((date.getUTCDay() + 1) % 7) * 86400000;
  const dates = Array.from({ length: monthOpen ? days : 7 }, (_, i) =>
    new Date(monthOpen ? Date.UTC(year, month, i + 1) : weekStart + i * 86400000).toISOString().slice(0, 10));
  const nextDayLabel = format(nextDate, { weekday: 'long', day: 'numeric', month: 'long' });

  return (
    <section className="academic-calendar" aria-label="Academic calendar">
      <div className="academic-month">
        <header>
          <div className="academic-month-title">
            <button type="button" className="academic-dial-button" aria-label={`Next day: ${nextDayLabel}`}
              title="Show next day" onClick={() => shift(1)}>
              <svg className="academic-dial" aria-hidden="true" viewBox="0 0 48 48">
                <circle cx="24" cy="24" r="21" fill="none" stroke="currentColor" />
                <circle cx="24" cy="24" r="16" fill="none" stroke="currentColor" strokeDasharray="1 3.2" />
                {labels.map((label, index) => (
                  <circle key={label} cx="24" cy="3" r="1.5" transform={`rotate(${index * 360 / labels.length} 24 24)`}
                    fill={index === selectedDay ? 'var(--amber)' : 'currentColor'} />
                ))}
                <g className="academic-hand" style={{ transform: `rotate(${selectedDay * 360 / labels.length}deg)` }}>
                  <path d="M24 24V8" stroke="var(--amber)" strokeWidth="2" strokeLinecap="round" />
                  <circle cx="24" cy="24" r="2.5" fill="var(--amber)" />
                </g>
              </svg>
            </button>
            <h2><button className="academic-view" type="button" aria-expanded={monthOpen}
              aria-label={monthOpen ? 'Show selected week' : 'Show full month'} onClick={() => setMonthOpen(!monthOpen)}>
              {format(date, { month: 'long', year: 'numeric' })}
              <svg className="academic-view-chevron" aria-hidden="true" viewBox="0 0 16 16">
                <path d="m4 6 4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.8"
                  strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button></h2>
          </div>
          <div className="academic-controls">
            <button type="button" className="academic-step" aria-label={monthOpen ? 'Previous month' : 'Previous week'} onClick={() => monthOpen ? changeMonth(-1) : shiftWeek(-1)}>‹</button>
            <button type="button" className="academic-today" onClick={() => setChoice(null)}>Today</button>
            <button type="button" className="academic-step" aria-label={monthOpen ? 'Next month' : 'Next week'} onClick={() => monthOpen ? changeMonth(1) : shiftWeek(1)}>›</button>
          </div>
        </header>
        <div className="academic-grid" data-month={monthOpen} role="group" aria-label="Choose a date">
          {monthOpen && labels.map(label => <span className="academic-weekday" key={label}>{label}</span>)}
          {dates.map((key, i) => {
            const dated = events.filter(e => e.date === key);
            const sessions = dayClasses(key, schedule, term);
            const marked = dated.length + sessions.length;
            return <button type="button" className="academic-day" key={key} style={monthOpen && i === 0 ? { gridColumnStart: offset + 1 } : undefined}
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
        {loading && <LoadingState as="p" compact label="Loading calendar" />}
        {errors.length > 0 && <p role="status">Could not load {errors.join(', ')}.</p>}
        {!loading && !errors.length && !entries.length && !classes.length && <p>No events scheduled.</p>}
        {agendaItems.length > 0 && (
          <AgendaItems
            key={selected}
            items={agendaItems}
            selected={selected}
            dateLabel={format(date, { weekday: 'long', day: 'numeric', month: 'short' })}
          />
        )}
        {next && <button type="button" className="academic-next" onClick={() => setChoice(next.date)}>
          <small>Next deadline</small><strong>{next.title}</strong>
          <span>{format(new Date(next.date + 'T12:00:00Z'), { day: 'numeric', month: 'short', year: 'numeric' })}</span>
        </button>}
      </div>
    </section>
  );
}

