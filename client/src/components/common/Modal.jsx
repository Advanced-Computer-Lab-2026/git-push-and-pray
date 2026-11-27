import { Component, useEffect, useId } from 'react';
import { createPortal } from 'react-dom';

// If something inside a dialog throws while rendering (e.g. an unexpected API response),
// show a message in the dialog instead of unmounting the whole app.
class DialogErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { failed: false };
  }

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (this.state.failed) {
      return (
        <p className="modal-error" role="alert">
          Part of this window could not be displayed. Close it and try again.
        </p>
      );
    }
    return this.props.children;
  }
}

/*
  Shared dialog. Rendered into <body> through a portal so it always covers the
  whole screen: page wrappers use entrance animations (transforms) and overflow
  clipping, and a `position: fixed` element inside a transformed ancestor would be
  positioned and clipped relative to that ancestor instead of the viewport.
*/
export default function Modal({ isOpen, onClose, title, children, footer, className = '' }) {
  const titleId = useId();

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  // Keep the page behind the dialog from scrolling while it is open.
  useEffect(() => {
    if (!isOpen || typeof document === 'undefined') return undefined;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const dialog = (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className={className ? `modal-content ${className}` : 'modal-content'}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h2 id={titleId}>{title}</h2>
          <button type="button" className="modal-close" onClick={onClose} aria-label="Close modal">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>
        <div className="modal-body">
          <DialogErrorBoundary>{children}</DialogErrorBoundary>
        </div>
        {footer && <div className="modal-footer">{footer}</div>}
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(dialog, document.body) : dialog;
}
