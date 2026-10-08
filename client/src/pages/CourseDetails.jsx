// Req 33 - select a registered course and view its assigned lecture, tutorial and lab details
import { useState } from 'react';
import { fetchCourseDetails, fetchMySchedule } from '../api/scheduleApi.js';
import BackButton from '../components/BackButton.jsx';
import useFetch from '../hooks/useFetch.js';
import '../styles/scheduling.css';

function SlotTable({ title, slots }) {
  return (
    <section>
      <h4>{title}</h4>
      {slots.length === 0 ? (
        <p className="muted">No {title.toLowerCase()} assigned.</p>
      ) : (
        <div className="table-scroll">
          <table className="table">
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
  const {
    data: schedule,
    error: scheduleError,
    loading: scheduleLoading,
  } = useFetch(fetchMySchedule);
  const [selectedCode, setSelectedCode] = useState('');
  const {
    data: details,
    error: detailsError,
    loading: detailsLoading,
  } = useFetch(
    () => (selectedCode ? fetchCourseDetails(selectedCode) : Promise.resolve(null)),
    [selectedCode],
  );

  return (
    <main className="page">
      <BackButton />
      <h2>My Registered Courses</h2>

      {scheduleLoading && <p role="status">Loading your courses…</p>}
      {scheduleError && (
        <p role="alert" className="alert">
          {scheduleError}
        </p>
      )}

      {schedule && (
        <>
          <label htmlFor="course-select">Select a course</label>
          <select
            id="course-select"
            className="input"
            value={selectedCode}
            onChange={(event) => setSelectedCode(event.target.value)}
          >
            <option value="">— Choose a course —</option>
            {schedule.courses.map((course) => (
              <option key={course.courseCode} value={course.courseCode}>
                {course.courseCode} · {course.courseName}
              </option>
            ))}
          </select>
        </>
      )}

      {detailsLoading && selectedCode && <p role="status">Loading course details…</p>}
      {detailsError && (
        <p role="alert" className="alert">
          {detailsError}
        </p>
      )}

      {details && (
        <div className="card">
          <h3>
            {details.course.courseCode} · {details.course.courseName}
          </h3>
          <p className="muted">
            {details.course.creditHours} credit hours · {details.term.season}{' '}
            {details.term.academicYear}
          </p>
          <SlotTable title="Lectures" slots={details.lecture} />
          <SlotTable title="Tutorials" slots={details.tutorial} />
          <SlotTable title="Labs" slots={details.lab} />
        </div>
      )}
    </main>
  );
}
