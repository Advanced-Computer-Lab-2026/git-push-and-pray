import Drawer from '@mui/material/Drawer';

// Secondary content / detail views: slides in from the right (full width on phones) instead of a popup.
export default function SidePanel({ isOpen, onClose, title, children, footer, width = 420 }) {
  return (
    <Drawer
      anchor="right"
      open={Boolean(isOpen)}
      onClose={onClose}
      slotProps={{ paper: { sx: { width: { xs: '100%', sm: width }, maxWidth: '100%' }, 'aria-label': title } }}
    >
      <div className="side-panel">
        <div className="modal-header">
          <h2>{title}</h2>
          <button type="button" className="modal-close" onClick={onClose} aria-label="Close panel">
            <span aria-hidden="true">✕</span>
          </button>
        </div>
        <div className="modal-body side-panel-body">{children}</div>
        {footer && <div className="modal-footer">{footer}</div>}
      </div>
    </Drawer>
  );
}
