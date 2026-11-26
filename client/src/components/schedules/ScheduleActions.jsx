import { useEffect, useRef, useState } from 'react';
import { downloadProcessedSchedulePdf } from '../../services/scheduleService';
import './ScheduleActions.css';

const PrintIcon = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M6 9V3h12v6" />
    <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
    <rect x="6" y="14" width="12" height="7" rx="1" />
    <path d="M18 12h.01" />
  </svg>
);

const DownloadIcon = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
    <path d="m7 10 5 5 5-5" />
    <path d="M12 15V3" />
  </svg>
);

const CheckIcon = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M20 6 9 17l-5-5" />
  </svg>
);

/**
 * Print and Download-PDF icon buttons for schedule pages.
 * - Print uses the browser's print dialog (print CSS hides the app chrome).
 * - Download calls the existing processed-schedule PDF endpoint.
 */
export default function ScheduleActions({
  iconOnly = false,
  showDownload = true,
  downloadDisabledReason = '',
  className = '',
}) {
  const [status, setStatus] = useState('idle'); // idle | loading | done
  const [error, setError] = useState('');
  const doneTimer = useRef(null);

  useEffect(() => () => clearTimeout(doneTimer.current), []);

  const handleDownload = async () => {
    setError('');
    setStatus('loading');
    try {
      await downloadProcessedSchedulePdf();
      setStatus('done');
      clearTimeout(doneTimer.current);
      doneTimer.current = setTimeout(() => setStatus('idle'), 2200);
    } catch (downloadError) {
      setStatus('idle');
      setError(downloadError.message || 'Could not download the processed schedule.');
    }
  };

  const downloadDisabled = status === 'loading' || Boolean(downloadDisabledReason);
  const downloadLabel = status === 'loading' ? 'Preparing PDF…' : status === 'done' ? 'Downloaded' : 'Download PDF';

  return (
    <div className={`schedule-actions ${iconOnly ? 'icons-only' : ''} ${className}`.trim()}>
      <div className="schedule-actions-group" role="group" aria-label="Schedule export">
        <button
          type="button"
          className="schedule-action-btn"
          onClick={() => window.print()}
          aria-label="Print schedule"
          title="Print schedule"
        >
          <span className="schedule-action-icon"><PrintIcon /></span>
          {!iconOnly && <span className="schedule-action-label">Print</span>}
        </button>

        {showDownload && (
          <button
            type="button"
            className={`schedule-action-btn is-primary ${status === 'done' ? 'is-done' : ''} ${status === 'loading' ? 'is-loading' : ''}`}
            onClick={handleDownload}
            disabled={downloadDisabled}
            aria-label={downloadDisabledReason ? `Download PDF (${downloadDisabledReason})` : downloadLabel}
            title={downloadDisabledReason || 'Download schedule as PDF'}
            aria-busy={status === 'loading'}
          >
            <span className="schedule-action-icon">
              <span className="schedule-action-glyph glyph-download"><DownloadIcon /></span>
              <span className="schedule-action-glyph glyph-done"><CheckIcon /></span>
            </span>
            {!iconOnly && <span className="schedule-action-label">{downloadLabel}</span>}
          </button>
        )}
      </div>

      <span className="schedule-actions-sr" aria-live="polite">
        {status === 'done' ? 'Schedule PDF downloaded.' : ''}
      </span>

      {error && <p className="schedule-actions-error" role="alert">{error}</p>}
    </div>
  );
}
