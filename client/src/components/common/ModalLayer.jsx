import { useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

export default function ModalLayer({ children, onClose, dismissOnBackdrop = true, className = '', ...dialogProps }) {
  const dialogRef = useRef(null);
  const startedOnBackdrop = useRef(true);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (typeof dialog.showModal === 'function') {
      dialog.showModal();
      return () => { if (dialog.open) dialog.close(); };
    }

    dialog.setAttribute('open', '');
    return () => dialog.removeAttribute('open');
  }, []);

  return createPortal(
    <dialog
      {...dialogProps}
      ref={dialogRef}
      className={`modal-overlay ${className}`.trim()}
      aria-modal="true"
      onCancel={event => {
        event.preventDefault();
        onClose();
      }}
      onKeyDown={event => event.stopPropagation()}
      onSubmit={event => event.stopPropagation()}
      onPointerDown={event => {
        event.stopPropagation();
        startedOnBackdrop.current = event.target === event.currentTarget;
      }}
      onClick={event => {
        event.stopPropagation();
        if (dismissOnBackdrop && startedOnBackdrop.current && event.target === event.currentTarget) onClose();
      }}
    >
      {children}
    </dialog>,
    document.body,
  );
}
