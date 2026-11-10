import { useEffect, useState } from 'react';
import WeeklySchedule from '../components/schedules/WeeklySchedule';
import { EmptyState, ErrorState, LoadingSkeleton } from '../components/common/States';
import {
  downloadProcessedSchedulePdf,
  getProcessedSchedule,
} from '../services/scheduleService';

const TEACHING_DAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday'];
const termText = (term) => [term?.season, term?.academicYear].filter(Boolean).join(' ');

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
  const days = TEACHING_DAYS.map((day) => {
    const sessions = week.find((entry) => entry.day === day)?.sessions;
    const list = Array.isArray(sessions) ? sessions : [];
    return { day, sessions: list, dayOff: list.length === 0 };
  });
  const hasSchedule = days.some((day) => day.sessions.length > 0);
  // The same calendar the weekly page uses, fed from the processed schedule.
  const calendarSchedule = hasSchedule
    ? {
        term: schedule.term,
        groupNumber: schedule.groupNumber,
        status: 'Processed',
        totalCreditHours: schedule.totalCreditHours ?? 0,
        daysOff: days.filter((day) => day.dayOff).map((day) => day.day),
        week: days,
        courses: [...new Map(days.flatMap((day) => day.sessions).map((session) => [session.courseCode, session])).values()].map(
          (session) => ({ courseCode: session.courseCode, courseName: session.courseName || '', creditHours: session.creditHours ?? '–' }),
        ),
      }
    : null;

  return (
    <>
      <style>{`
        @media print {
          @page { size: landscape; margin: 12mm; }
          .app-header,
          .processed-schedule-header,
          .processed-schedule-actions,
          .ws-toolbar,
          .ws-daytabs,
          .ws-aside { display: none !important; }
          .app-main,
          .processed-schedule-page { margin: 0 !important; max-width: none !important; padding: 0 !important; }
          .sg { max-height: none !important; overflow: visible !important; }
        }
      `}</style>
      <div className="processed-schedule-page">
        <header className="page-header-container processed-schedule-header">
          <div className="page-title-group">
            <h1>My Processed Schedule</h1>
            {schedule?.term && (
              <p className="page-subtitle">
                {termText(schedule.term)}
                {schedule.groupNumber != null && ` - Group ${schedule.groupNumber}`}
              </p>
            )}
          </div>
          {hasSchedule && (
            <div className="processed-schedule-actions" style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem' }}>
              <button type="button" className="btn-secondary" onClick={() => window.print()}>
                Print
              </button>
              <button type="button" className="btn-primary" disabled={downloading} onClick={handleDownload}>
                {downloading ? 'Preparing PDF...' : 'Download PDF'}
              </button>
            </div>
          )}
        </header>

        {loading && <LoadingSkeleton lines={5} label="Loading processed schedule" />}
        {error && <ErrorState title="Schedule unavailable" message={error} />}
        {!loading && !error && !hasSchedule && <EmptyState title="No processed schedule yet" description="Your processed schedule appears here once your advisor has processed it." />}

        {!loading && !error && calendarSchedule && <WeeklySchedule schedule={calendarSchedule} />}
      </div>
    </>
  );
}
