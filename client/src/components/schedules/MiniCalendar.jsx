import { useMemo } from 'react';
import ScheduleGrid from './ScheduleGrid';
import { DAY_ORDER, buildWeek, sessionType } from './gridLayout';
import './WeeklySchedule.css';

/**
 * Read-only compact preview of a list of sessions ({ day, courseCode, type, startTime, endTime, room }).
 * Only days that have sessions are drawn, so it stays narrow enough for phones. Clashes are marked.
 */
export default function MiniCalendar({ sessions, label = 'Schedule preview', emptyText = 'Nothing to preview yet.', clashNoun = 'in this draft' }) {
  const week = useMemo(() => {
    const days = DAY_ORDER.map((day) => ({
      day,
      dayOff: false,
      sessions: sessions.filter((session) => session.day === day),
    })).filter((day) => day.sessions.length > 0);
    return buildWeek(days);
  }, [sessions]);

  if (week.days.length === 0) return <p className="slot-muted">{emptyText}</p>;

  const clashes = week.days.reduce((sum, day) => sum + day.items.filter((item) => item.clashWith.length > 0).length, 0);
  const summary = week.days
    .map((day) => `${day.day}: ${day.items.map((item) => `${item.courseCode} ${sessionType(item)} ${item.startTime}-${item.endTime}`).join(', ')}`)
    .join('. ');

  return (
    <div className="mini-calendar">
      <ScheduleGrid week={week} days={week.days} compact label={`${label}. ${summary}`} />
      {clashes > 0 && (
        <p className="mini-calendar-clash" role="status">
          <span className="sg-clash-mark" aria-hidden="true">!</span>
          {clashes} overlapping session{clashes === 1 ? '' : 's'} {clashNoun}
        </p>
      )}
    </div>
  );
}
