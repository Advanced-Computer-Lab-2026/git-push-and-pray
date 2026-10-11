import { useEffect, useState } from 'react';
import {
  downloadProcessedSchedulePdf,
  getProcessedSchedule,
} from '../services/scheduleService';

const TEACHING_DAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday'];

const getErrorMessage = (error) =>
  error.response?.data?.message || error.message || 'Unable to load the processed schedule.';

export default function ProcessedSchedule() {
  const [schedule, setSchedule] = useState(null);
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState(false);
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

  const handleDownload = async () => {
    setError('');
    setDownloading(true);
    try {
      await downloadProcessedSchedulePdf();
    } catch (downloadError) {
      setError(getErrorMessage(downloadError));
    } finally {
      setDownloading(false);
    }
  };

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
    <>
      <style>{`
        @media print {
          @page { size: landscape; margin: 12mm; }
          .app-header,
          .processed-schedule-header,
          .processed-schedule-actions { display: none !important; }
          .app-main,
          .processed-schedule-page { margin: 0 !important; max-width: none !important; padding: 0 !important; }
          .processed-schedule-grid { overflow: visible !important; }
          .processed-schedule-grid table { min-width: 0 !important; width: 100%; font-size: 9pt; }
          .processed-schedule-session { break-inside: avoid; }
        }
      `}</style>
      <main className="processed-schedule-page" style={{ margin: '0 auto', maxWidth: '1200px', padding: '1.5rem' }}>
        <header className="processed-schedule-header" style={{ alignItems: 'center', display: 'flex', flexWrap: 'wrap', gap: '1rem', justifyContent: 'space-between' }}>
          <div>
            <h1>My Processed Schedule</h1>
            {schedule?.term && (
              <p>
                {[schedule.term.season, schedule.term.academicYear].filter(Boolean).join(' ')}
                {schedule.groupNumber != null && ` - Group ${schedule.groupNumber}`}
              </p>
            )}
          </div>
          {hasSchedule && (
            <div className="processed-schedule-actions" style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem' }}>
              <button type="button" onClick={() => window.print()}>
                Print
              </button>
              <button type="button" disabled={downloading} onClick={handleDownload}>
                {downloading ? 'Preparing PDF...' : 'Download PDF'}
              </button>
            </div>
          )}
        </header>

        {loading && <p role="status">Loading processed schedule...</p>}
        {error && <p role="alert">{error}</p>}
        {!loading && !error && !hasSchedule && <p>No processed schedule yet.</p>}

        {!loading && !error && hasSchedule && (
          <>
            <p>Total credit hours: {schedule.totalCreditHours ?? 0}</p>
            <div className="processed-schedule-grid" style={{ overflowX: 'auto' }}>
              <table style={{ borderCollapse: 'collapse', minWidth: '900px', width: '100%' }}>
                <thead>
                  <tr>
                    <th scope="col" style={{ borderBottom: '1px solid #bbb', padding: '0.65rem', textAlign: 'left' }}>Time</th>
                    {days.map(({ day }) => (
                      <th key={day} scope="col" style={{ borderBottom: '1px solid #bbb', padding: '0.65rem', textAlign: 'left' }}>
                        {day}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {times.map((time) => (
                    <tr key={time}>
                      <th scope="row" style={{ borderBottom: '1px solid #ddd', padding: '0.65rem', textAlign: 'left', verticalAlign: 'top' }}>
                        {time}
                      </th>
                      {days.map(({ day, sessions }) => {
                        const matchingSessions = (Array.isArray(sessions) ? sessions : [])
                          .filter((session) => session.startTime === time)
                          .sort((left, right) => String(left.startTime).localeCompare(String(right.startTime)));

                        return (
                          <td key={`${day}-${time}`} style={{ borderBottom: '1px solid #ddd', padding: '0.65rem', verticalAlign: 'top' }}>
                            {matchingSessions.map((session, index) => (
                              <div className="processed-schedule-session" key={`${session.courseCode}-${session.type}-${index}`} style={{ marginBottom: '0.75rem' }}>
                                <strong>{session.courseCode}</strong>
                                <div>{session.type}</div>
                                <div>{session.startTime} - {session.endTime}</div>
                                <div>{session.room || '-'}</div>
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
    </>
  );
}