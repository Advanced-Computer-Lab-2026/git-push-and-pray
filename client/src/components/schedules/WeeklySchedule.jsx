import './WeeklySchedule.css';

const termLabel = (term) => [term?.season, term?.academicYear].filter(Boolean).join(' ');

const LEGEND = [
  { type: 'lecture', label: 'Lecture' },
  { type: 'tutorial', label: 'Tutorial' },
  { type: 'lab', label: 'Lab' },
];

export default function WeeklySchedule({ schedule }) {
  return (
    <div className="weekly-schedule">
      <div className="weekly-toolbar">
        <div className="weekly-summary">
          <span className="weekly-chip term">{termLabel(schedule.term) || 'Term'}</span>
          {schedule.groupNumber && <span className="weekly-chip group">Group {schedule.groupNumber}</span>}
          <span className="weekly-chip status">{schedule.status}</span>
          <span className="weekly-chip credits">{schedule.totalCreditHours} credit hours</span>
          <span className="weekly-chip days-off">Days off: {schedule.daysOff.join(', ') || 'none'}</span>
        </div>
        <ul className="weekly-legend" aria-label="Session types">
          {LEGEND.map(({ type, label }) => (
            <li key={type} className={`weekly-legend-item ${type}`}>{label}</li>
          ))}
        </ul>
      </div>

      <div className="weekly-grid">
        {schedule.week.map((day, index) => (
          <section
            key={day.day}
            className={`weekly-day ${day.dayOff ? 'is-off' : ''}`}
            style={{ '--day-index': index }}
          >
            <h3>
              <span>{day.day}</span>
              {!day.dayOff && day.sessions.length > 0 && (
                <span className="weekly-day-count" aria-label={`${day.sessions.length} sessions`}>
                  {day.sessions.length}
                </span>
              )}
            </h3>
            {day.dayOff && <p className="weekly-off-label">Day off</p>}
            {day.sessions.map((session) => (
              <article key={`${session.courseCode}-${session.type}-${session.startTime}`} className={`weekly-session ${session.type}`}>
                <div className="weekly-time">{session.startTime} – {session.endTime}</div>
                <div className="weekly-code">{session.courseCode}</div>
                <div className="weekly-name">{session.courseName}</div>
                <div className="weekly-meta">
                  <span className="weekly-type">{session.type}{session.groupNumber ? ` · ${session.groupNumber}` : ''}</span>
                  {session.room && <span className="weekly-room">{session.room}</span>}
                </div>
                {session.instructor && <div className="weekly-meta">{session.instructor}</div>}
              </article>
            ))}
          </section>
        ))}
      </div>

      <div className="weekly-courses-wrap">
        <table className="weekly-courses">
          <thead>
            <tr><th>Course code</th><th>Course name</th><th>Credit hours</th></tr>
          </thead>
          <tbody>
            {schedule.courses.map((course) => (
              <tr key={course.courseCode}><td>{course.courseCode}</td><td>{course.courseName}</td><td>{course.creditHours}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
