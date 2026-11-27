import { Component, useId } from 'react';
import ModalLayer from './ModalLayer';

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
export default function Modal({ isOpen, onClose, title, children, footer, className = '', role }) {
  const titleId = useId();

  if (!isOpen) return null;

  return (
    <ModalLayer role={role} aria-labelledby={titleId} onClose={onClose}>
      <div className={`modal-content ${className}`.trim()}>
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
    </ModalLayer>
  );
}
