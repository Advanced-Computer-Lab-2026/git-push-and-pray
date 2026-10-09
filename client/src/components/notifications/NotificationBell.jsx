import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useNotifications } from '../../context/NotificationContext';
import './NotificationBell.css';

// Icon per category. Unknown categories fall back to the "system" icon.
const CATEGORY_ICONS = {
  schedule: '📅',
  advising: '🎓',
  academic: '📚',
  system: '⚙️',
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
 * - Opening the flyout lists notifications; unread ones are highlighted.
 * - Each row can be toggled read/unread, and "Mark all as read" clears everything.
 */
function NotificationBellInner() {
  const { notifications, unreadCount, loading, error, fetchNotifications, setReadStatus, toggleRead, markAllAsRead } =
    useNotifications();
  const [isOpen, setIsOpen] = useState(false);
  const rootRef = useRef(null);
  const navigate = useNavigate();

  // While open: close on outside click or Escape. The cleanup removes the listeners when the
  // flyout closes, so we never keep document-level handlers around for no reason.
  useEffect(() => {
    if (!isOpen) return undefined;

    const handleMouseDown = (event) => {
      if (rootRef.current && !rootRef.current.contains(event.target)) setIsOpen(false);
    };
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') setIsOpen(false);
    };

    document.addEventListener('mousedown', handleMouseDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const handleToggleOpen = () => {
    // Refresh right when the user opens the flyout so they never read stale data.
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
    <div className="notif-bell-root" ref={rootRef}>
      <button
        type="button"
        className={`notif-bell-btn ${isOpen ? 'notif-bell-btn--active' : ''}`}
        onClick={handleToggleOpen}
        aria-haspopup="true"
        aria-expanded={isOpen}
        aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : 'Notifications, none unread'}
        title="Notifications"
      >
        <span aria-hidden="true">🔔</span>
        {unreadCount > 0 && (
          <span className="notif-badge" aria-hidden="true">
            {badgeText}
          </span>
        )}
      </button>

      {isOpen && (
        <div className="notif-flyout" role="region" aria-label="Notifications">
          <div className="notif-flyout-header">
            <div>
              <h2 className="notif-flyout-title">Notifications</h2>
              <p className="notif-flyout-sub">{unreadCount > 0 ? `${unreadCount} unread` : 'All caught up'}</p>
            </div>
            <button
              type="button"
              className="notif-markall-btn"
              onClick={markAllAsRead}
              disabled={unreadCount === 0}
            >
              Mark all as read
            </button>
          </div>

          {error && <div className="notif-error">⚠️ {error}</div>}

          <div className="notif-list-wrapper">
            {loading ? (
              <p className="notif-empty">Loading notifications...</p>
            ) : notifications.length === 0 ? (
              <div className="notif-empty">
                <span className="notif-empty-icon" aria-hidden="true">📭</span>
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
                        {CATEGORY_ICONS[item.category] || CATEGORY_ICONS.system}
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
                      title={item.isRead ? 'Mark as unread' : 'Mark as read'}
                    >
                      {item.isRead ? 'Mark unread' : 'Mark read'}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}