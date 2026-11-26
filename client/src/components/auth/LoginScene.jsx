import { useState } from 'react';
import './LoginScene.css';

const courses = {
  math: { name: 'Mathematics', type: 'Lecture', room: 'H1', instructor: 'Dr. Mona Adel', code: 'MATH 201' },
  data: { name: 'Data Structures', type: 'Tutorial', room: 'C2.201', instructor: 'Omar Hassan', code: 'CSEN 301' },
  lab: { name: 'Digital Logic', type: 'Lab', room: 'B4.105', instructor: 'Salma Youssef', code: 'ELCT 201' },
  design: { name: 'Software Design', type: 'Lecture', room: 'H4', instructor: 'Dr. Nadia Ali', code: 'CSEN 402' },
  networks: { name: 'Computer Networks', type: 'Tutorial', room: 'C3.204', instructor: 'Karim Amin', code: 'NETW 301' },
};

const slots = [['08:30', '10:00'], ['10:15', '11:45'], ['12:00', '13:30'], ['13:45', '15:15'], ['15:45', '17:15']];
const week = [
  ['Saturday', ['math', 'data', 'lab']],
  ['Sunday', [null, 'design', 'networks']],
  ['Monday', ['data', null, 'math']],
  ['Tuesday', [null, 'networks', 'lab', 'design']],
  ['Wednesday', ['math', 'lab']],
  ['Thursday', [null, 'design', 'data']],
];

export default function LoginScene() {
  const [activeDay, setActiveDay] = useState(0);
  const [filter, setFilter] = useState('All classes');
  const [expanded, setExpanded] = useState(null);
  const [day, sessions] = week[activeDay];
  const matches = course => course && (filter === 'All classes' || courses[course].type === filter);
  const count = sessions.filter(matches).length;

  return (
    <section className="week-preview" aria-label="Sample weekly schedule">
      <header className="week-heading">
        <div className="week-heading-line">
          <svg className="week-dial" viewBox="0 0 64 64" aria-hidden="true">
            <circle cx="32" cy="32" r="27" fill="none" stroke="currentColor" />
            <circle cx="32" cy="32" r="21" fill="none" stroke="currentColor" strokeDasharray="1 4.5" />
            {week.map(([name], index) => (
              <circle key={name} cx="32" cy="5" r="2" transform={`rotate(${index * 60} 32 32)`}
                fill={index === activeDay ? 'var(--amber)' : 'currentColor'} />
            ))}
            <g className="week-hand" style={{ transform: `rotate(${activeDay * 60}deg)` }}>
              <path d="M32 32V10" fill="none" stroke="var(--amber)" strokeWidth="2" strokeLinecap="round" />
              <circle cx="32" cy="32" r="3" fill="var(--amber)" />
            </g>
          </svg>
          <h3>Weekly schedule</h3>
        </div>
        <div className="week-selector" role="group" aria-label="Choose a day">
          <span aria-hidden="true" className="week-marker" style={{ transform: `translateX(${activeDay * 100}%)` }} />
          {week.map(([name, classes], index) => (
            <button key={name} type="button" aria-label={name} aria-pressed={activeDay === index}
              onClick={() => { setActiveDay(index); setExpanded(null); }}>
              {name.slice(0, 3)}
              <span className="week-load" aria-hidden="true">
                {slots.map(([start], i) => <i key={start} className={matches(classes[i]) ? 'occupied' : ''} />)}
              </span>
            </button>
          ))}
        </div>
      </header>
      <div className="week-agenda">
        <div className="week-caption">
          <h4>{day}</h4>
          <select aria-label="Filter by session type" value={filter}
            onChange={event => { setFilter(event.target.value); setExpanded(null); }}>
            {['All classes', 'Lecture', 'Tutorial', 'Lab'].map(type => <option key={type}>{type}</option>)}
          </select>
        </div>
        <p className="week-count" role="status">{count} {count === 1 ? 'class' : 'classes'}<span className="week-sr"> on {day}</span></p>
        {count > 0 ? (
          <ol key={day + filter}>
            {sessions.map((course, index) => {
              if (!matches(course)) return null;
              const { name, type, room, instructor, code } = courses[course];
              const [start, end] = slots[index];
              const open = expanded === index;
              return (
                <li key={start}>
                  <time dateTime={start}>{start}</time>
                  <div className="week-course" data-expanded={open}>
                    <button type="button" aria-expanded={open} aria-controls={`preview-slot-${index}`}
                      onClick={() => setExpanded(open ? null : index)}>
                      <span><strong>{name}</strong><small>{type} · {room}</small></span>
                      <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
                        <path d="m4 6 4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    </button>
                    <div id={`preview-slot-${index}`} hidden={!open} className="week-details">
                      <strong>{code} · Group 1</strong>
                      <span>{start}–{end} · Room {room}</span>
                      <span>{instructor}</span>
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
        ) : (
          <div className="week-empty">
            <p>No {filter.toLowerCase()} sessions on {day}.</p>
            <button type="button" onClick={() => setFilter('All classes')}>Show all classes</button>
          </div>
        )}
      </div>
    </section>
  );
}
