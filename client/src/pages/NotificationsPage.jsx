import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useNotifications } from '../context/NotificationContext';
import { EmptyState, LoadingSkeleton } from '../components/common/States';
import { formatDateTime } from '../utils/format';
import './NotificationsPage.css';

const CATEGORY_LABELS = {
  advising: 'Advising',
  schedule: 'Schedule',
  academic: 'Academic',
  system: 'System',
};

export default function NotificationsPage() {
  useEffect(() => {
    document.title = 'Notifications · GUC Schedule';
  }, []);

  // These actions update the same provider as the bell, so its unread badge stays in sync.
  const {
    notifications,
    unreadCount,
    loading,
    error,
    fetchNotifications,
    setReadStatus,
    markAllAsRead,
  } = useNotifications();

  return (
    <section className="notifications-page" aria-labelledby="notifications-heading">
      <header className="page-header-container notifications-page-header">
        <div className="page-title-group">
          <h1 id="notifications-heading">Notifications</h1>
          <p className="page-subtitle" aria-live="polite">
            {unreadCount === 0 ? 'You are all caught up.' : `${unreadCount} unread notification${unreadCount === 1 ? '' : 's'}`}
          </p>
        </div>
        <button
          type="button"
          className="btn-primary"
          onClick={markAllAsRead}
          disabled={unreadCount === 0 || loading}
        >
          Mark all as read
        </button>
      </header>

      {error && (
        <div className="notifications-error" role="alert">
          {error}
          <button type="button" onClick={fetchNotifications}>Try again</button>
        </div>
      )}

      {loading ? (
        <LoadingSkeleton lines={5} label="Loading notifications" />
      ) : notifications.length === 0 ? (
        <EmptyState title="You have no notifications yet." description="New updates about your schedule and advising appear here." />
      ) : (
        <ul className="notifications-list">
          {notifications.map((notification) => (
            <li
              key={notification._id}
              className={`notifications-item ${notification.isRead ? 'is-read' : 'is-unread'}`}
            >
              <div className="notifications-item-heading">
                {!notification.isRead && <span className="notifications-unread-dot" aria-label="Unread" />}
                <h2>{notification.title}</h2>
              </div>
              <p className="notifications-message">{notification.message}</p>
              <div className="notifications-foot">
                <p className="notifications-meta">
                  <span>{CATEGORY_LABELS[notification.category] || CATEGORY_LABELS.system}</span>
                  <time dateTime={notification.createdAt}>{formatDateTime(notification.createdAt, 'Date unavailable')}</time>
                </p>
                <div className="notifications-actions">
                  {notification.link && (
                    <Link className="notifications-link" to={notification.link}>
                      Open related page
                    </Link>
                  )}
                  <button
                    type="button"
                    className="notifications-toggle"
                    onClick={() => setReadStatus(notification._id, !notification.isRead)}
                    aria-label={notification.isRead ? `Mark ${notification.title} as unread` : `Mark ${notification.title} as read`}
                  >
                    {notification.isRead ? 'Mark unread' : 'Mark read'}
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
