import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Drawer from '@mui/material/Drawer';
import { useNotifications } from '../../context/NotificationContext';
import Icon from '../common/Icon';
import './NotificationBell.css';

// Icon per category. Unknown categories fall back to the "system" icon.
const CATEGORY_ICONS = {
  schedule: 'calendar',
  advising: 'user',
  academic: 'book',
  system: 'info',
};

/**
 * Turns an ISO date into "Just now", "10 mins ago", "Yesterday"...
 * Educational note: users scan relative times faster than full dates in an inbox.
 */
function formatRelativeTime(dateInput) {
  const minutes = Math.floor((Date.now() - new Date(dateInput).getTime()) / 60000);
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes} min${minutes === 1 ? '' : 's'} ago`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;

  const days = Math.floor(hours / 24);
  if (days === 1) return 'Yesterday';
  if (days < 7) return `${days} days ago`;
  return new Date(dateInput).toLocaleDateString();
}

/**
 * Public component used by AppShell.
 *
 * Educational note:
 * It consumes the provider mounted by AppShell, so the inbox and header badge share one
 * server-backed state and updates appear in both places immediately.
 */
export default function NotificationBell() {
  return <NotificationBellInner />;
}

/**
 * Notification bell + flyout (Requirement 5)
 *
 * - The red badge is the "unread indicator" visible on every page.
 * - Opening the drawer lists notifications; unread ones are highlighted.
 * - Each row can be toggled read/unread, and "Mark all as read" clears everything.
 */
function NotificationBellInner() {
  const { notifications, unreadCount, loading, error, fetchNotifications, setReadStatus, toggleRead, markAllAsRead } =
    useNotifications();
  const [isOpen, setIsOpen] = useState(false);
  const navigate = useNavigate();

  const handleToggleOpen = () => {
    // Refresh right when the user opens the drawer so they never read stale data.
    if (!isOpen) fetchNotifications();
    setIsOpen((open) => !open);
  };

  // Clicking the text of a notification = "I have seen this": mark it read, then follow its link.
  const handleItemClick = (item) => {
    if (!item.isRead) setReadStatus(item._id, true);
    if (item.link) {
      setIsOpen(false);
      navigate(item.link);
    }
  };

  const badgeText = unreadCount > 99 ? '99+' : String(unreadCount);

  return (
    <div className="notif-bell-root">
      <button
        type="button"
        className={`notif-bell-btn ${isOpen ? 'notif-bell-btn--active' : ''}`}
        onClick={handleToggleOpen}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : 'Notifications, none unread'}
      >
        <Icon name="bell" size={22} />
        {unreadCount > 0 && (
          <span className="notif-badge" aria-hidden="true">
            {badgeText}
          </span>
        )}
      </button>

      <Drawer
        anchor="right"
        open={isOpen}
        onClose={() => setIsOpen(false)}
        slotProps={{ paper: { sx: { width: 'min(100vw, 400px)' }, 'aria-label': 'Notifications' } }}
      >
        <div className="notif-flyout">
          <div className="notif-flyout-header">
            <div>
              <h2 className="notif-flyout-title">Notifications</h2>
              <p className="notif-flyout-sub">{unreadCount > 0 ? `${unreadCount} unread` : 'All caught up'}</p>
            </div>
            <button type="button" className="notif-close-btn" onClick={() => setIsOpen(false)} aria-label="Close notifications">
              <Icon name="close" />
            </button>
          </div>

          <div className="notif-flyout-bar">
            <button
              type="button"
              className="notif-markall-btn"
              onClick={markAllAsRead}
              disabled={unreadCount === 0}
            >
              Mark all as read
            </button>
            <Link to="/notifications" className="notif-viewall" onClick={() => setIsOpen(false)}>
              View all
            </Link>
          </div>

          {error && <div className="notif-error" role="alert">{error}</div>}

          <div className="notif-list-wrapper">
            {loading ? (
              <p className="notif-empty">Loading notifications...</p>
            ) : notifications.length === 0 ? (
              <div className="notif-empty">
                <p>You have no notifications yet.</p>
              </div>
            ) : (
              <ul className="notif-list">
                {notifications.map((item) => (
                  <li
                    key={item._id}
                    className={`notif-item ${item.isRead ? 'notif-item--read' : 'notif-item--unread'}`}
                  >
                    {/* Two sibling buttons (not nested): nesting buttons is invalid HTML. */}
                    <button type="button" className="notif-item-body" onClick={() => handleItemClick(item)}>
                      <span className="notif-item-icon" aria-hidden="true">
                        <Icon name={CATEGORY_ICONS[item.category] || CATEGORY_ICONS.system} size={18} />
                      </span>
                      <span className="notif-item-text">
                        <span className="notif-item-title">
                          {!item.isRead && <span className="notif-unread-dot" aria-label="Unread" />}
                          {item.title}
                        </span>
                        <span className="notif-item-message">{item.message}</span>
                        <span className="notif-item-time">{formatRelativeTime(item.createdAt)}</span>
                      </span>
                    </button>
                    <button
                      type="button"
                      className="notif-toggle-btn"
                      onClick={() => toggleRead(item._id)}
                    >
                      {item.isRead ? 'Mark unread' : 'Mark read'}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </Drawer>
    </div>
  );
}