import './WeeklySchedule.css';

const termLabel = (term) => [term?.season, term?.academicYear].filter(Boolean).join(' ');

export default function WeeklySchedule({ schedule }) {
  return (
    <div className="weekly-schedule">
      <div className="weekly-toolbar">
        <div className="weekly-summary">
          {termLabel(schedule.term) && <strong className="weekly-term">{termLabel(schedule.term)}</strong>}
          {schedule.groupNumber && <span className="weekly-chip group">Group {schedule.groupNumber}</span>}
          <span className="weekly-chip status">{schedule.status}</span>
          {schedule.totalCreditHours != null && <span className="weekly-chip credits">{schedule.totalCreditHours} credit hours</span>}
          <span className="weekly-accessible-summary">Days off: {schedule.daysOff.join(', ') || 'none'}</span>
        </div>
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
            {day.dayOff && <div className="weekly-rest">
              <svg className="rest-landscape" viewBox="0 0 104 50" aria-hidden="true" fill="none" strokeLinecap="round">
                <g className="rest-sun">
                  <circle cx="52" cy="27" r="11" fill="var(--amber)" fillOpacity=".26" stroke="currentColor" strokeWidth="1.5" />
                  <path d="M52 7v3m-15 4 2 2m26-2-2 2" stroke="currentColor" strokeWidth="1.5" />
                </g>
                <path d="M4 35c13 0 18-9 29-9 12 0 21 12 35 12s20-7 32-7v15H4Z" fill="var(--bg-tint)" />
                <path d="M4 35c13 0 18-9 29-9 12 0 21 12 35 12s20-7 32-7M29 43h21m8 0h6" stroke="var(--rest-horizon)" strokeWidth="1.4" />
              </svg>
              <span>Day off</span>
            </div>}
            {day.sessions.map((session) => (
              <article key={`${session.courseCode}-${session.type}-${session.startTime}`} className={`weekly-session ${session.type}`}>
                <div className="weekly-time"><time dateTime={session.startTime}>{session.startTime}</time> – <time dateTime={session.endTime}>{session.endTime}</time></div>
                <header className="weekly-slot-heading">
                  <h4 className="weekly-name">{session.courseName || session.courseCode}</h4>
                  {session.courseName && <span className="weekly-code">{session.courseCode}</span>}
                </header>
                <div className="weekly-slot-details">
                  <span className="weekly-type">{session.type}{session.groupNumber && ` \u00b7 ${session.groupNumber}`}</span>
                  {session.room && <span className="weekly-slot-line">
                    <svg viewBox="0 0 20 20" aria-label="Room" role="img"><path d="M16 8c0 4-6 9-6 9S4 12 4 8a6 6 0 0 1 12 0Z"/><circle cx="10" cy="8" r="2"/></svg>
                    {session.room}
                  </span>}
                  {session.instructor && <span className="weekly-slot-line">
                    <svg viewBox="0 0 20 20" aria-label="Instructor" role="img"><circle cx="10" cy="6" r="3"/><path d="M3.5 17c0-3.3 2.8-5.5 6.5-5.5s6.5 2.2 6.5 5.5"/></svg>
                    {session.instructor}
                  </span>}
                </div>
              </article>
            ))}
          </section>
        ))}
      </div>

      <section className="weekly-course-list" aria-labelledby="weekly-courses-title">
        <header className="course-list-heading"><h2 id="weekly-courses-title">Courses</h2>
          <span aria-label={`${schedule.courses.length} courses`}>{schedule.courses.length}</span>
        </header>
        {schedule.courses.map(course => {
          const sessions = schedule.week.flatMap(day => day.sessions
            .filter(session => session.courseCode === course.courseCode)
            .map(session => ({ ...session, day: day.day })));
          return (
            <details className="weekly-course-row" key={course.courseCode} name="weekly-course">
              <summary>
                <span className="course-list-code">{course.courseCode}</span>
                <span className="course-list-title"><strong>{course.courseName}</strong>
                  <small>{sessions.length} {sessions.length === 1 ? 'session' : 'sessions'} per week</small>
                </span>
                {course.creditHours != null && <span className="course-list-credits">{course.creditHours} credit {course.creditHours === 1 ? 'hour' : 'hours'}</span>}
                <svg className="course-list-toggle" viewBox="0 0 16 16" width="28" height="28" aria-hidden="true"><path d="m4 6 4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
              </summary>
              {sessions.length ? <ul className="course-meetings">
                {sessions.map((slot, index) => (
                  <li key={index}>
                    <strong className={`course-meeting-kind ${slot.type}`}>{slot.type}</strong>
                    <div><strong>{slot.day} · {slot.startTime}–{slot.endTime}</strong>
                      <span>{[slot.room && `Room ${slot.room}`, slot.instructor,
                        (slot.groupNumber || schedule.groupNumber) && `Group ${slot.groupNumber || schedule.groupNumber}`].filter(Boolean).join(' · ')}</span>
                    </div>
                  </li>
                ))}
              </ul> : <p className="course-no-meetings">No sessions assigned yet.</p>}
            </details>
          );
        })}
      </section>
    </div>
  );
}
