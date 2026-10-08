import '../styles/scheduling.css';

const typeLabel = (type) => type.charAt(0).toUpperCase() + type.slice(1);

// week: { Saturday: [entry, ...], Sunday: [...], ... } as returned by the API
export default function WeeklySchedule({ week }) {
  return (
    <div className="weekly-schedule">
      {Object.entries(week).map(([day, entries]) => (
        <section key={day} className="weekly-schedule__day">
          <h4>{day}</h4>
          {entries.length === 0 ? (
            <p className="muted">Day off</p>
          ) : (
            <div className="table-scroll">
              <table className="table">
                <thead>
                  <tr>
                    <th>Time</th>
                    <th>Course</th>
                    <th>Type</th>
                    <th>Group</th>
                    <th>Room</th>
                    <th>Instructor</th>
                  </tr>
                </thead>
                <tbody>
                  {entries.map((entry) => (
                    <tr key={`${entry.courseCode}-${entry.type}-${entry.startTime}`}>
                      <td>
                        {entry.startTime} – {entry.endTime}
                      </td>
                      <td>
                        {entry.courseCode} · {entry.courseName}
                      </td>
                      <td>{typeLabel(entry.type)}</td>
                      <td>{entry.groupNumber}</td>
                      <td>{entry.room || '—'}</td>
                      <td>{entry.instructor || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ))}
    </div>
  );
}
