import { useEffect, useState } from 'react';
import { getProcessedSchedule } from '../services/scheduleService';
import ScheduleActions from '../components/schedules/ScheduleActions';
import './ProcessedSchedule.css';
import PageHero from '../components/common/PageHero';
import LoadingState from '../components/common/LoadingState';

const TEACHING_DAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday'];

const getErrorMessage = (error) =>
  error.response?.data?.message || error.message || 'Unable to load the processed schedule.';

export default function ProcessedSchedule() {
  const [schedule, setSchedule] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;

    getProcessedSchedule()
      .then((response) => {
        if (!response.success) throw new Error(response.message);
        if (!cancelled) setSchedule(response.data ?? null);
      })
      .catch((requestError) => {
        if (!cancelled) setError(getErrorMessage(requestError));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const week = Array.isArray(schedule?.week) ? schedule.week : [];
  const days = TEACHING_DAYS.map((day) =>
    week.find((entry) => entry.day === day) ?? { day, sessions: [] },
  );
  const times = [...new Set(
    days.flatMap((day) =>
      (Array.isArray(day.sessions) ? day.sessions : [])
        .map((session) => session.startTime)
        .filter(Boolean),
    ),
  )].sort((left, right) => String(left).localeCompare(String(right)));
  const hasSchedule = week.length > 0;

  return (
    <main className="processed-schedule-page">
      <PageHero
        iconPath="/my-schedule"
        title="My Processed Schedule"
        subtitle={schedule?.term ? (
          <p className="processed-schedule-term">
            {[schedule.term.season, schedule.term.academicYear].filter(Boolean).join(' ')}
            {schedule.groupNumber != null && ` - Group ${schedule.groupNumber}`}
          </p>
        ) : null}
        actions={hasSchedule ? <ScheduleActions className="processed-schedule-actions" /> : null}
      />

      {loading && <LoadingState as="p" compact className="processed-schedule-state" label="Loading processed schedule" />}
      {error && <p className="processed-schedule-state is-error" role="alert">{error}</p>}
      {!loading && !error && !hasSchedule && <p className="processed-schedule-state">No processed schedule yet.</p>}

      {!loading && !error && hasSchedule && (
        <>
          <p className="processed-schedule-credits">
            Total credit hours: <strong>{schedule.totalCreditHours ?? 0}</strong>
          </p>
          <div className="processed-schedule-grid">
            <table>
              <thead>
                <tr>
                  <th scope="col">Time</th>
                  {days.map(({ day }) => (
                    <th key={day} scope="col">{day}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {times.map((time) => (
                  <tr key={time}>
                    <th scope="row">{time}</th>
                    {days.map(({ day, sessions }) => {
                      const matchingSessions = (Array.isArray(sessions) ? sessions : [])
                        .filter((session) => session.startTime === time)
                        .sort((left, right) => String(left.startTime).localeCompare(String(right.startTime)));

                      return (
                        <td key={`${day}-${time}`}>
                          {matchingSessions.map((session, index) => (
                            <div
                              className={`processed-schedule-session ${String(session.type || '').toLowerCase()}`}
                              key={`${session.courseCode}-${session.type}-${index}`}
                            >
                              <strong>{session.courseCode}</strong>
                              <div className="processed-session-type">{session.type}</div>
                              <div className="processed-session-time">{session.startTime} - {session.endTime}</div>
                              <div className="processed-session-room">{session.room || '-'}</div>
                            </div>
                          ))}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </main>
  );
}
