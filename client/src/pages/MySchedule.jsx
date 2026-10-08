// Req 49 - download or print my processed schedule
import { useState } from 'react';
import { downloadMySchedule, fetchMySchedule } from '../api/scheduleApi.js';
import BackButton from '../components/BackButton.jsx';
import WeeklySchedule from '../components/WeeklySchedule.jsx';
import useFetch from '../hooks/useFetch.js';
import '../styles/scheduling.css';

export default function MySchedule() {
  const { data: schedule, error, loading } = useFetch(fetchMySchedule);
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState('');

  const handleDownload = async () => {
    setDownloading(true);
    setDownloadError('');
    try {
      await downloadMySchedule();
    } catch {
      setDownloadError('Could not download your schedule. Please try again.');
    } finally {
      setDownloading(false);
    }
  };

  return (
    <main className="page">
      <BackButton />
      <h2>My Schedule</h2>

      {loading && <p role="status">Loading your schedule…</p>}
      {error && (
        <p role="alert" className="alert">
          {error}
        </p>
      )}

      {schedule && (
        <>
          <p className="muted">
            {schedule.term.season} {schedule.term.academicYear}
            {schedule.groupNumber && ` · Group ${schedule.groupNumber}`} ·{' '}
            {schedule.totalCreditHours} credit hours
          </p>

          <div className="toolbar no-print">
            <button type="button" className="btn" onClick={handleDownload} disabled={downloading}>
              {downloading ? 'Preparing PDF…' : 'Download PDF'}
            </button>
            <button type="button" className="btn btn--secondary" onClick={() => window.print()}>
              Print
            </button>
          </div>
          {downloadError && (
            <p role="alert" className="alert">
              {downloadError}
            </p>
          )}

          <WeeklySchedule week={schedule.week} />
        </>
      )}
    </main>
  );
}
