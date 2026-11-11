import Drawer from '@mui/material/Drawer';
import useMediaQuery from '@mui/material/useMediaQuery';
import Icon from './Icon';

// Secondary content / detail views instead of a popup. Slides in from the right; with `sheetOnMobile`
// it becomes a bottom sheet on phones so the page behind stays visible.
export default function SidePanel({ isOpen, onClose, title, children, footer, width = 420, sheetOnMobile = false }) {
  const phone = useMediaQuery('(max-width:599.95px)', { noSsr: true });
  const asSheet = sheetOnMobile && phone;

  return (
    <Drawer
      anchor={asSheet ? 'bottom' : 'right'}
      open={Boolean(isOpen)}
      onClose={onClose}
      slotProps={{
        paper: {
          sx: asSheet
            ? { maxHeight: '80dvh', borderTopLeftRadius: 16, borderTopRightRadius: 16 }
            : { width: { xs: '100%', sm: width }, maxWidth: '100%' },
          'aria-label': title,
        },
      }}
    >
      <div className="side-panel">
        <div className="modal-header">
          <h2>{title}</h2>
          <button type="button" className="modal-close" onClick={onClose} aria-label="Close panel">
            <Icon name="close" />
          </button>
        </div>
        <div className="modal-body side-panel-body">{children}</div>
        {footer && <div className="modal-footer">{footer}</div>}
      </div>
    </Drawer>
  );
}
