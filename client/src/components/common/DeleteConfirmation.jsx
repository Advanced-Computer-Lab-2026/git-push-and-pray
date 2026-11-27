import { useId, useState } from 'react';
import ModalLayer from './ModalLayer';
import './DeleteConfirmation.css';

export default function DeleteConfirmation({ title, children, detail, onCancel, onConfirm, confirmLabel }) {
  const titleId = useId();
  const bodyId = useId();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  async function confirm() {
    if (pending) return;
    setPending(true);
    setError('');
    try {
      await onConfirm();
      onCancel();
    } catch (cause) {
      setError(cause?.response?.data?.message || cause?.message || 'Could not delete this item.');
    } finally {
      setPending(false);
    }
  }

  function cancel() {
    if (!pending) onCancel();
  }

  return (
    <ModalLayer className="delete-confirm-overlay" onClose={cancel} dismissOnBackdrop={false}
      aria-labelledby={titleId} aria-describedby={bodyId}>
      <div className="modal-content delete-confirmation">
        <div className="modal-body delete-confirm-content">
          <span className="delete-confirm-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor"
              strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 7h16m-11 0V4h6v3m3 0-1 13H7L6 7m4 4v5m4-5v5" />
            </svg>
          </span>
          <div className="delete-confirm-copy">
            <h2 id={titleId}>{title}</h2>
            <div id={bodyId}>
              <p>{children}</p>
              {detail && <p className="delete-confirm-detail">{detail}</p>}
            </div>
            {error && <p className="delete-confirm-error" role="alert">{error}</p>}
          </div>
        </div>
        <footer className="modal-footer delete-confirm-actions">
          <button type="button" className="btn-secondary" disabled={pending} onClick={cancel}>Cancel</button>
          <button type="button" className="btn-danger" disabled={pending} onClick={confirm}>
            {pending ? 'Deleting…' : confirmLabel}
          </button>
        </footer>
      </div>
    </ModalLayer>
  );
}
