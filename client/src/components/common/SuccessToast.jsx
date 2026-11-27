import { createPortal } from 'react-dom';
import './SuccessToast.css';

export default function SuccessToast({ message, onDismiss }) {
  if (!message) return null;

  return createPortal(
    <div className="success-toast">
      <span className="success-toast-icon" aria-hidden="true">
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="m5 12 4 4L19 6" />
        </svg>
      </span>
      <p role="status">{message}</p>
      <button type="button" className="success-toast-dismiss" aria-label="Dismiss confirmation" onClick={onDismiss}>
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="m6 6 12 12M18 6 6 18" />
        </svg>
      </button>
    </div>,
    document.body,
  );
}
