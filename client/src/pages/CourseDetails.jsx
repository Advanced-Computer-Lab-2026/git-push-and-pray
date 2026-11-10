import { useEffect, useState } from 'react';
import { getCourseDetails, getMySchedule } from '../services/scheduleService';
import DataTable from '../components/common/DataTable';
import { EmptyState, ErrorState, LoadingSkeleton } from '../components/common/States';

const getErrorMessage = (error) =>
  error.response?.data?.message || error.message || 'Unable to load course schedule.';

function SlotTable({ title, type, slots, groupNumber }) {
  if (slots.length === 0) {
    return <p className="muted">No {type} assigned yet.</p>;
  }

  const columns = [
    { key: 'day', header: 'Day', render: (slot) => slot.day || '-' },
    { key: 'startTime', header: 'Start time', render: (slot) => slot.startTime || '-' },
    { key: 'endTime', header: 'End time', render: (slot) => slot.endTime || '-' },
    { key: 'room', header: 'Room', render: (slot) => slot.room || '-' },
    { key: 'instructor', header: 'Instructor', render: (slot) => slot.instructor || '-' },
    { key: 'groupNumber', header: 'Group number', render: (slot) => slot.groupNumber ?? groupNumber ?? '-' },
  ];

  return (
    <section className="course-slot-section">
      <h3>{title}</h3>
      <DataTable
        columns={columns}
        rows={slots.map((slot, index) => ({ ...slot, id: `${slot.day ?? ''}-${slot.startTime ?? ''}-${index}` }))}
        caption={`${title} sessions`}
        pageSize={10}
      />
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
    document.title = 'Course details · GUC Schedule';
  }, []);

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
    <section className="course-details-page">
      <header className="page-header-container">
        <div className="page-title-group">
          <h1>Registered Course Details</h1>
          {schedule?.totalCreditHours != null && (
            <p className="page-subtitle">Total credit hours: {schedule.totalCreditHours}</p>
          )}
        </div>
      </header>

      {scheduleLoading && <LoadingSkeleton lines={3} label="Loading registered courses" />}
      {scheduleError && <ErrorState title="Courses unavailable" message={scheduleError} />}
      {!scheduleLoading && !scheduleError && courses.length === 0 && (
        <EmptyState title="You have no registered courses yet." description="Courses you register for appear here." />
      )}

      {!scheduleLoading && !scheduleError && courses.length > 0 && (
        <div className="field-stack course-picker">
          <label htmlFor="registered-course">Course</label>
          <select
            id="registered-course"
            className="form-control"
            value={selectedCode}
            onChange={(event) => setSelectedCode(event.target.value)}
          >
            <option value="">Select a course</option>
            {courses.map((course) => (
              <option key={course.courseCode} value={course.courseCode}>
                {course.courseCode} - {course.courseName}
              </option>
            ))}
          </select>
        </div>
      )}

      {detailsLoading && <LoadingSkeleton lines={4} label="Loading course details" />}
      {detailsError && <ErrorState title="Course details unavailable" message={detailsError} />}

      {details && (
        <section aria-labelledby="course-details-heading">
          <h2 id="course-details-heading">{details.course.courseCode} - {details.course.courseName}</h2>
          <p className="muted">Credit hours: {details.course.creditHours}</p>
          <SlotTable title="Lecture" type="lecture" slots={details.lecture ?? []} groupNumber={schedule?.groupNumber} />
          <SlotTable title="Tutorial" type="tutorial" slots={details.tutorial ?? []} groupNumber={schedule?.groupNumber} />
          <SlotTable title="Lab" type="lab" slots={details.lab ?? []} groupNumber={schedule?.groupNumber} />
        </section>
      )}
    </section>
  );
}
