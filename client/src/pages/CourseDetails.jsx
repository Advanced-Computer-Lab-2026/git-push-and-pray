import { useEffect, useState } from 'react';
import { getCourseDetails, getMySchedule } from '../services/scheduleService';
import PageHero from '../components/common/PageHero';

const getErrorMessage = (error) =>
  error.response?.data?.message || error.message || 'Unable to load course schedule.';

function SlotTable({ title, type, slots, groupNumber }) {
  if (slots.length === 0) {
    return <p>No {type} assigned yet.</p>;
  }

  return (
    <section style={{ marginTop: '1.5rem' }}>
      <h3>{title}</h3>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ borderCollapse: 'collapse', minWidth: '640px', width: '100%' }}>
          <thead>
            <tr>
              {['Day', 'Start time', 'End time', 'Room', 'Instructor', 'Group number'].map((heading) => (
                <th key={heading} scope="col" style={{ borderBottom: '1px solid #a9b0b8', padding: '0.65rem', textAlign: 'left' }}>
                  {heading}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {slots.map((slot, index) => (
              <tr key={`${slot.day ?? ''}-${slot.startTime ?? ''}-${index}`}>
                <td style={{ padding: '0.65rem' }}>{slot.day || '-'}</td>
                <td style={{ padding: '0.65rem' }}>{slot.startTime || '-'}</td>
                <td style={{ padding: '0.65rem' }}>{slot.endTime || '-'}</td>
                <td style={{ padding: '0.65rem' }}>{slot.room || '-'}</td>
                <td style={{ padding: '0.65rem' }}>{slot.instructor || '-'}</td>
                <td style={{ padding: '0.65rem' }}>{slot.groupNumber ?? groupNumber ?? '-'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export default function CourseDetails() {
  const [schedule, setSchedule] = useState(null);
  const [scheduleLoading, setScheduleLoading] = useState(true);
  const [scheduleError, setScheduleError] = useState('');
  const [selectedCode, setSelectedCode] = useState('');
  const [details, setDetails] = useState(null);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [detailsError, setDetailsError] = useState('');

  useEffect(() => {
    let cancelled = false;

    getMySchedule()
      .then((response) => {
        if (!response.success) throw new Error(response.message);
        if (!cancelled) setSchedule(response.data);
      })
      .catch((error) => {
        if (!cancelled) setScheduleError(getErrorMessage(error));
      })
      .finally(() => {
        if (!cancelled) setScheduleLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!selectedCode) {
      setDetails(null);
      setDetailsError('');
      setDetailsLoading(false);
      return undefined;
    }

    let cancelled = false;
    setDetails(null);
    setDetailsError('');
    setDetailsLoading(true);

    getCourseDetails(selectedCode)
      .then((response) => {
        if (!response.success) throw new Error(response.message);
        if (!cancelled) setDetails(response.data);
      })
      .catch((error) => {
        if (!cancelled) setDetailsError(getErrorMessage(error));
      })
      .finally(() => {
        if (!cancelled) setDetailsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedCode]);

  const courses = Array.isArray(schedule?.courses) ? schedule.courses : [];

  return (
    <main className="page page-narrow">
      <PageHero
        title="Registered Course Details"
        subtitle="Every course you are registered in, with its rooms, instructors and slots."
      />

      {scheduleLoading && <p role="status">Loading registered courses...</p>}
      {scheduleError && <p role="alert">{scheduleError}</p>}

      {!scheduleLoading && !scheduleError && courses.length === 0 && (
        <p>You have no registered courses yet.</p>
      )}

      {!scheduleLoading && !scheduleError && courses.length > 0 && (
        <>
          <label htmlFor="registered-course">Course</label>
          <select
            id="registered-course"
            value={selectedCode}
            onChange={(event) => setSelectedCode(event.target.value)}
            style={{ display: 'block', margin: '0.5rem 0 1rem', maxWidth: '100%', minWidth: '280px', padding: '0.6rem' }}
          >
            <option value="">Select a course</option>
            {courses.map((course) => (
              <option key={course.courseCode} value={course.courseCode}>
                {course.courseCode} - {course.courseName}
              </option>
            ))}
          </select>
          {schedule.totalCreditHours != null && (
            <p>Total credit hours: {schedule.totalCreditHours}</p>
          )}
        </>
      )}

      {detailsLoading && <p role="status">Loading course details...</p>}
      {detailsError && <p role="alert">{detailsError}</p>}

      {details && (
        <section>
          <h2>{details.course.courseCode} - {details.course.courseName}</h2>
          <p>Credit hours: {details.course.creditHours}</p>
          <SlotTable title="Lecture" type="lecture" slots={details.lecture ?? []} groupNumber={schedule?.groupNumber} />
          <SlotTable title="Tutorial" type="tutorial" slots={details.tutorial ?? []} groupNumber={schedule?.groupNumber} />
          <SlotTable title="Lab" type="lab" slots={details.lab ?? []} groupNumber={schedule?.groupNumber} />
        </section>
      )}
    </main>
  );
}