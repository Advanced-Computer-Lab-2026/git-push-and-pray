import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import apiClient from '../services/apiClient';

function countdown(deadline, now) {
  const remainingMs = new Date(deadline).getTime() - now;
  if (!Number.isFinite(remainingMs) || remainingMs <= 0) return 'deadline passed';
  const totalMinutes = Math.floor(remainingMs / 60000);
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;
  return [days ? `${days}d` : null, hours ? `${hours}h` : null, `${minutes}m`].filter(Boolean).join(' ');
}

export default function AdvisingDeadlineBanner() {
  const [summary, setSummary] = useState(null);
  const [error, setError] = useState('');
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    let active = true;
    apiClient.get('/reminders/advising-deadline')
      .then(({ data }) => {
        if (active) setSummary(data.data);
      })
      .catch((requestError) => {
        if (active) setError(requestError.response?.data?.message || 'Could not load the advising deadline.');
      });
    const timer = setInterval(() => setNow(Date.now()), 60000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  if (error) return <p role="alert">{error}</p>;
  if (!summary?.term) return null;

  return (
    <aside className="dashboard-card" aria-label="Advising deadline reminder">
      <span className="dashboard-card-kicker">Advising deadline</span>
      <strong>{countdown(summary.term.advisingDeadline, now)} remaining</strong>
      <span>
        {summary.openScheduleCount} open advising schedule{summary.openScheduleCount === 1 ? '' : 's'} for{' '}
        {summary.term.season} {summary.term.academicYear}.
      </span>
      {summary.link && <Link to={summary.link}>View open schedules</Link>}
    </aside>
  );
}
