import { useEffect, useState } from 'react';
import { perspectives, previewWeek } from './loginCalendarPreview';
import './LoginScene.css';

const cycleMs = 8000;
const reduceMotion = '(prefers-reduced-motion: reduce)';
const previews = perspectives.map(perspective => ({ ...perspective, week: previewWeek(perspective) }));

export default function LoginScene({ initialRole }) {
  const first = previews.find(item => item.role === initialRole) || previews[0];
  const [view, setView] = useState(first);
  const [dayPosition, setDayPosition] = useState(first.day);
  const [filter, setFilter] = useState('All events');
  const [expanded, setExpanded] = useState(null);
  const [playing, setPlaying] = useState(() => !initialRole && !window.matchMedia?.(reduceMotion).matches);
  const [visible, setVisible] = useState(() => !document.hidden);
  const { week } = view;
  const activeDay = dayPosition % week.length;
  const day = week[activeDay];
  const matches = entry => filter === 'All events' || entry.type === filter ||
    (filter === 'All classes' && entry.type !== 'Deadline');
  const entries = day.entries.filter(matches);
  const deadlineDay = week.findIndex((date, i) => i >= activeDay && date.entries.some(entry => entry.type === 'Deadline'));

  function showView(next) {
    setView(next);
    selectDay(next.day);
    setFilter('All events');
    setExpanded(null);
  }

  function selectDay(index) {
    setDayPosition(current => current - current % week.length + index);
  }

  function chooseDay(index) {
    setPlaying(false);
    selectDay(index);
    setExpanded(null);
  }

  useEffect(() => {
    const media = window.matchMedia?.(reduceMotion);
    const respectMotion = () => { if (media.matches) setPlaying(false); };
    const onVisibility = () => setVisible(!document.hidden);
    media?.addEventListener('change', respectMotion);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      media?.removeEventListener('change', respectMotion);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  useEffect(() => {
    if (!playing || !visible) return;
    const timer = window.setTimeout(() => showView(previews[(previews.indexOf(view) + 1) % previews.length]), cycleMs);
    return () => window.clearTimeout(timer);
  }, [view, playing, visible]);

  return (
    <section className="week-preview" aria-label="Sample academic calendar"
      onFocusCapture={() => setPlaying(false)}>
      <header className="week-heading">
        <div className="week-heading-line">
          <button type="button" className="week-clock" aria-label={`Next day: ${week[(activeDay + 1) % week.length].label}`}
            title="Show next day" onClick={() => {
              setPlaying(false);
              setDayPosition(current => current + 1);
              setExpanded(null);
            }}>
            <svg className="week-dial" viewBox="0 0 64 64" aria-hidden="true">
              <circle cx="32" cy="32" r="27" fill="none" stroke="currentColor" />
              <circle cx="32" cy="32" r="21" fill="none" stroke="currentColor" strokeDasharray="1 4.5" />
              {week.map(({ label }, index) => (
                <circle key={label} cx="32" cy="5" r="2" transform={`rotate(${index * 360 / 7} 32 32)`}
                  fill={index === activeDay ? 'var(--amber)' : 'currentColor'} />
              ))}
              <g className="week-hand" style={{ transform: `rotate(${dayPosition * 360 / week.length}deg)` }}>
                <path d="M32 32V10" fill="none" stroke="var(--amber)" strokeWidth="2" strokeLinecap="round" />
                <circle cx="32" cy="32" r="3" fill="var(--amber)" />
              </g>
            </svg>
          </button>
          <div>
            <h3>Weekly calendar</h3>
            <select className="week-role" aria-label="Preview calendar for role" value={view.role}
              onChange={event => { setPlaying(false); showView(previews.find(item => item.role === event.target.value)); }}>
              {previews.map(item => <option key={item.role} value={item.role}>{item.label}</option>)}
            </select>
          </div>
        </div>
        <div className="week-selector" role="group" aria-label="Choose a date">
          <span aria-hidden="true" className="week-marker" style={{ transform: `translateX(${activeDay * 100}%)` }} />
          {week.map(({ date, label, caption, entries: items }, index) => (
            <button key={label} type="button" aria-label={label + ', ' + caption} aria-pressed={activeDay === index}
              onClick={() => chooseDay(index)}>
              <small>{label.slice(0, 3)}</small><span>{date.getUTCDate()}</span>
              <span className="week-load" aria-hidden="true">
                {items.filter(matches).map(entry => <i key={entry.title} className={entry.type === 'Deadline' ? 'deadline' : 'occupied'} />)}
              </span>
            </button>
          ))}
        </div>
      </header>
      <div className="week-agenda">
        <div className="week-caption">
          <h4>{day.label}<small>{day.caption}</small></h4>
          {view.classes && <select aria-label="Filter by session type" value={filter}
            onChange={event => { setPlaying(false); setFilter(event.target.value); setExpanded(null); }}>
            {['All events', 'All classes', 'Lecture', 'Tutorial', 'Lab', 'Deadline'].map(type => <option key={type}>{type}</option>)}
          </select>}
        </div>
        {entries.length ? (
          <ol key={view.role + day.label + filter}>
            {entries.map(({ title, time, subtitle, details, type }) => {
              const open = expanded === title;
              const id = 'preview-' + title.replaceAll(' ', '-');
              return (
                <li key={title}>
                  <time dateTime={time}>{time}</time>
                  <div className="week-course" data-expanded={open} data-deadline={type === 'Deadline'}>
                    <button type="button" aria-expanded={open} aria-controls={id}
                      onClick={() => { setPlaying(false); setExpanded(open ? null : title); }}>
                      <span><strong>{title}</strong><small>{subtitle}</small></span>
                      <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
                        <path d="m4 6 4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    </button>
                    <div id={id} hidden={!open} className="week-details">
                      {details.map(line => <span key={line}>{line}</span>)}
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
        ) : (
          <div className="week-empty">
            <p>{day.entries.length ? 'No matching events.' : 'No events scheduled.'}</p>
            {filter !== 'All events' && <button type="button" onClick={() => setFilter('All events')}>Show all events</button>}
          </div>
        )}
        {deadlineDay >= 0 && <button type="button" className="week-deadline-link"
          onClick={() => {
            chooseDay(deadlineDay);
            setFilter('All events');
            setExpanded(week[deadlineDay].entries.find(entry => entry.type === 'Deadline').title);
          }}>
          <span>Next deadline</span>
          <strong>{week[deadlineDay].caption}</strong><span aria-hidden="true">→</span>
        </button>}
      </div>
    </section>
  );
}
