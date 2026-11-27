import WeeklySchedule from './WeeklySchedule';
import './GroupTimetable.css';

const WEEK_DAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];

export const normalizeDay = (day) => {
  const value = String(day ?? '').trim();
  if (!value) return '';
  return WEEK_DAYS.find((name) => name.slice(0, 3).toLowerCase() === value.slice(0, 3).toLowerCase()) || value;
};

const asList = (value) => (Array.isArray(value) ? value : []);

export function weekFromCourses(courses) {
  const sessions = asList(courses).flatMap((course) =>
    asList(course.slots).map((slot) => ({
      courseCode: course.courseCode,
      courseName: course.courseName,
      type: String(slot.type ?? '').toLowerCase(),
      groupNumber: slot.groupNumber,
      day: normalizeDay(slot.day),
      startTime: slot.startTime,
      endTime: slot.endTime,
      room: slot.room ?? '',
      instructor: slot.instructor ?? '',
    })),
  );
  const used = new Set(sessions.map((session) => session.day).filter(Boolean));
  const days = [
    ...WEEK_DAYS.filter((day) => day !== 'Friday' || used.has('Friday')),
    ...[...used].filter((day) => !WEEK_DAYS.includes(day)),
  ];
  return days.map((day) => ({
    day,
    sessions: sessions
      .filter((session) => session.day === day)
      .sort((left, right) => String(left.startTime ?? '').localeCompare(String(right.startTime ?? ''))),
  }));
}

export default function GroupTimetable({ courses, week, showCourses = false }) {
  const days = (week ? asList(week) : weekFromCourses(courses)).map((day) => ({
    day: normalizeDay(day.day),
    sessions: asList(day.sessions).map((session) => ({ ...session, type: String(session.type ?? '').toLowerCase() })),
  }));
  const schedule = {
    week: days,
    courses: asList(courses),
    daysOff: days.filter((day) => day.sessions.length === 0).map((day) => day.day),
    status: '',
  };
  return (
    <div className={`group-timetable${showCourses ? '' : ' is-grid-only'}`}>
      <WeeklySchedule schedule={schedule} />
    </div>
  );
}
