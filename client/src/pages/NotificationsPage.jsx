import { Link } from 'react-router-dom';
import { useNotifications } from '../context/NotificationContext';
import './NotificationsPage.css';
import PageHero from '../components/common/PageHero';
import LoadingState from '../components/common/LoadingState';

const CATEGORY_LABELS = {
  advising: 'Advising',
  schedule: 'Schedule',
  academic: 'Academic',
  system: 'System',
};

const EVENT_LABELS = {
  swap_opened: 'Swap opened',
  swap_completed: 'Swap completed',
  schedule_ready_for_review: 'Schedule ready for review',
  slot_change_approved: 'Slot change approved',
  slot_change_rejected: 'Slot change rejected',
  schedule_processed: 'Schedule processed',
  schedule_reopened: 'Schedule reopened',
  extra_hours_approved: 'Extra hours approved',
  extra_hours_rejected: 'Extra hours rejected',
  extra_hours_payment_succeeded: 'Payment successful',
  extra_hours_payment_failed: 'Payment failed',
  extra_hours_payment_cancelled: 'Payment cancelled',
  extra_hours_deferred: 'Charge deferred',
  extra_hours_refunded: 'Payment refunded',
  extra_hours_cancelled: 'Request cancelled',
  graduation_plan_accepted: 'Graduation plan accepted',
  graduation_plan_rejected: 'Graduation plan rejected',
  advisor_graduation_plan_rejected: 'Graduation plan returned for revision',
  exit_exam_approved: 'Exit-exam request approved',
  exit_exam_rejected: 'Exit-exam request rejected',
  coordinator_graduation_plan_submitted: 'Graduation plan submitted',
  coordinator_exit_exam_submitted: 'Exit-exam request',
  coordinator_mandatory_removal_submitted: 'Mandatory-course removal request',
  coordinator_extra_hours_submitted: 'Extra-hours request',
  coordinator_financial_reversal_submitted: 'Financial reversal request',
  advisor_student_assigned: 'Student assignment',
  advisor_slot_change_submitted: 'Slot change submitted',
  advisor_slot_change_withdrawn: 'Slot change withdrawn',
};

function formatDate(dateInput) {
  const date = new Date(dateInput);
  return Number.isNaN(date.getTime()) ? 'Date unavailable' : date.toLocaleString();
}

export default function NotificationsPage() {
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
      <Link className="notifications-back page-nav-control" to="/dashboard">← Back to dashboard</Link>
      <PageHero
        iconPath="/notifications"
        title="Notifications"
        titleId="notifications-heading"
        subtitle={(
          <p className="notifications-summary" aria-live="polite">
            {loading || error ? null : unreadCount === 0 ? 'You are all caught up.' : `${unreadCount} unread notification${unreadCount === 1 ? '' : 's'}`}
          </p>
        )}
        actions={(
          <button
            type="button"
            className="notifications-mark-all"
            onClick={markAllAsRead}
            disabled={unreadCount === 0 || loading}
          >
            Mark all as read
          </button>
        )}
      />

      {error && (
        <div className="notifications-error" role="alert">
          {error}
          <button type="button" onClick={fetchNotifications}>Try again</button>
        </div>
      )}

      {loading ? (
        <LoadingState as="p" className="notifications-state" label="Loading notifications" />
      ) : notifications.length === 0 ? (
        <div className="notifications-state">
          <p>You have no notifications yet.</p>
        </div>
      ) : (
        <ul className="notifications-list">
          {notifications.map((notification) => (
            <li
              key={notification._id}
              className={`notifications-item ${notification.isRead ? 'is-read' : 'is-unread'}`}
            >
              <div className="notifications-item-content">
                <div className="notifications-item-heading">
                  {!notification.isRead && <span className="notifications-unread-dot" aria-label="Unread" />}
                  <h2>{notification.title}</h2>
                  <span className="notifications-category">
                    {CATEGORY_LABELS[notification.category] || CATEGORY_LABELS.system}
                  </span>
                  {notification.eventType && (
                    <span className="notifications-event-type">
                      {EVENT_LABELS[notification.eventType] || notification.eventType.replaceAll('_', ' ')}
                    </span>
                  )}
                </div>
                <p>{notification.message}</p>
                <time dateTime={notification.createdAt}>{formatDate(notification.createdAt)}</time>
                {notification.link && (
                  <Link className="notifications-link" to={notification.link}>
                    Open related page
                  </Link>
                )}
              </div>
              <button
                type="button"
                className="notifications-toggle"
                onClick={() => setReadStatus(notification._id, !notification.isRead)}
                aria-label={notification.isRead ? `Mark ${notification.title} as unread` : `Mark ${notification.title} as read`}
              >
                {notification.isRead ? 'Mark unread' : 'Mark read'}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
