import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { getCourseDetails, getMySchedule } from '../services/scheduleService.js';
import useFetch from '../hooks/useFetch.js';
import '../styles/scheduling.css';



function SlotTable({ title, slots }) {
  return (
    <section className="schedule-day">
      <h4>{title}</h4>
      {slots.length === 0 ? (
        <p className="day-off">No {title.toLowerCase()} assigned.</p>
      ) : (
        <div className="table-scroll">
          <table className="schedule-table">
            <thead>
              <tr>
                <th>Group</th>
                <th>Day</th>
                <th>Time</th>
                <th>Room</th>
                <th>Instructor</th>
              </tr>
            </thead>
            <tbody>
              {slots.map((slot) => (
                <tr key={`${slot.type}-${slot.day}-${slot.startTime}`}>
                  <td>{slot.groupNumber}</td>
                  <td>{slot.day}</td>
                  <td>
                    {slot.startTime} – {slot.endTime}
                  </td>
                  <td>{slot.room || '—'}</td>
                  <td>{slot.instructor || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export default function CourseDetails() {
  const navigate = useNavigate();
  const [selectedCode, setSelectedCode] = useState('');

  // 1) load the student's registered courses for the dropdown
  const schedule = useFetch(getMySchedule);
  // 2) load the chosen course's details whenever the selection changes
  const details = useFetch(
    () => (selectedCode ? getCourseDetails(selectedCode) : Promise.resolve(null)),
    [selectedCode],
  );

  return (
    <div> 
      <div className="page-header-container">
        <div className="page-title-group">
          <h1>My Registered Courses</h1>
          <p className="page-subtitle">
            Pick a course to see its lecture, tutorial and lab details.
          </p>
        </div>
        <button type="button" className="btn-secondary btn-sm" onClick={() => navigate(-1)}>
          ← Back
        </button>
      </div>

      {schedule.loading && <p role="status">Loading your courses…</p>}
      {schedule.error && <div className="error-box">{schedule.error}</div>}

      {schedule.data && (
        <div className="form-group">
          <label htmlFor="course-select">Course</label>
          <select
            id="course-select"
            className="form-control"
            value={selectedCode}
            onChange={(event) => setSelectedCode(event.target.value)}
          >
            <option value="">— Choose a course —</option>
            {(schedule.data?.courses ?? []).map((course) => (
  <option key={course.courseCode} value={course.courseCode}>
    {course.courseCode} · {course.courseName}
  </option>
))}
          </select>
        </div>
      )}

      {selectedCode && details.loading && <p role="status">Loading course details…</p>}
      {details.error && <div className="error-box">{details.error}</div>}

      {details.data && (
        <div className="card">
          <h3>
            {details.data.course.courseCode} · {details.data.course.courseName}
          </h3>
          <p className="page-subtitle">
            {details.data.course.creditHours} credit hours · {details.data.term.season}{' '}
            {details.data.term.academicYear}
          </p>
          <SlotTable title="Lectures" slots={details.data.lecture} />
          <SlotTable title="Tutorials" slots={details.data.tutorial} />
          <SlotTable title="Labs" slots={details.data.lab} />
        </div>
      )}
    </div>
  );
}
