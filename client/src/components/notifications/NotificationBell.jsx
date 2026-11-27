import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useNotifications } from '../../context/NotificationContext';
import LoadingState from '../common/LoadingState';
import './NotificationBell.css';

// Icon per category. Unknown categories fall back to the "system" icon.
// Quiet monochrome line icons — one stroke voice, no emoji.
const Icon = ({ d, size = 18 }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>
);

const CATEGORY_ICONS = {
  schedule: <Icon d="M4 7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7Zm0 3h16M8 3.5V6m8-2.5V6" />,
  advising: <Icon d="m3 8.5 9-4 9 4-9 4-9-4Zm3 3.2V16c0 1.1 2.7 2.5 6 2.5s6-1.4 6-2.5v-4.3M21 8.5V14" />,
  academic: <Icon d="M4 5.5A1.5 1.5 0 0 1 5.5 4H11v16H5.5A1.5 1.5 0 0 1 4 18.5v-13Zm16 0A1.5 1.5 0 0 0 18.5 4H13v16h5.5a1.5 1.5 0 0 0 1.5-1.5v-13Z" />,
  system: <Icon d="M12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5Zm7.4 4.9.1-.9-.1-.9 1.3-1.2-.6-1.7-1.7-.4-.6-1.6.6-1.7-1.2-1.3-1.7.6-1.3-1.2L9.7 4l-1.7-.6-1.2 1.3.6 1.7L5.8 8l-1.7.4-.6 1.7 1.3 1.2-.1.9.1.9-1.3 1.2.6 1.7 1.7.4.6 1.6-.6 1.7 1.2 1.3 1.7-.6 1.3 1.2 1.7-.5 1.7.5 1.2-1.2-.6-1.7.7-1.6 1.7-.4.6-1.7-1.3-1.2Z" />,
};

const EVENT_TYPE_LABELS = {
  coordinator_graduation_plan_submitted: 'Graduation plan submitted',
  coordinator_exit_exam_submitted: 'Exit-exam request',
  coordinator_mandatory_removal_submitted: 'Mandatory-course removal request',
  coordinator_extra_hours_submitted: 'Extra-hours request',
  coordinator_financial_reversal_submitted: 'Financial reversal request',
  advisor_student_assigned: 'Student assignment',
  advisor_slot_change_submitted: 'Slot change submitted',
  advisor_slot_change_withdrawn: 'Slot change withdrawn',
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
      if (event.target.closest?.('dialog.modal-overlay[open]')) return;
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
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M6 9.5a6 6 0 0 1 12 0c0 3.2.8 4.8 1.7 5.9.4.5 0 1.3-.7 1.3H5c-.7 0-1.1-.8-.7-1.3C5.2 14.3 6 12.7 6 9.5ZM10 20a2 2 0 0 0 4 0" />
        </svg>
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

          {error && (
            <div className="notif-error">
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ verticalAlign: '-2px', marginRight: 6 }}>
                <path d="M12 4.5 2.8 20h18.4L12 4.5Zm0 6v4m0 3v.2" />
              </svg>
              {error}
            </div>
          )}

          <div className="notif-list-wrapper">
            {loading ? (
              <LoadingState as="p" compact className="notif-empty" label="Loading notifications" />
            ) : notifications.length === 0 ? (
              <div className="notif-empty">
                <span className="notif-empty-icon" aria-hidden="true">
                  <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M3 13.5 6 5h12l3 8.5M3 13.5v4a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-4M3 13.5h5l1 2h6l1-2h5" />
                  </svg>
                </span>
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
                        {item.eventType && (
                          <span className="notif-item-event">
                            {EVENT_TYPE_LABELS[item.eventType] || item.eventType.replaceAll('_', ' ')}
                          </span>
                        )}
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
          <Link className="notif-all-link" to="/notifications" onClick={() => setIsOpen(false)}>
            View all notifications
          </Link>
        </div>
      )}
    </div>
  );
}
