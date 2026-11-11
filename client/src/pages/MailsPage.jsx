import { useEffect } from 'react';
import { useMail } from '../context/MailContext';
import StatusChip from '../components/common/StatusChip';
import { EmptyState, ErrorState, LoadingSkeleton } from '../components/common/States';
import { formatDateTime } from '../utils/format';
import './MailsPage.css';

function formatMailDate(dateString) {
  if (!dateString) return '';
  const date = new Date(dateString);
  const now = new Date();
  const diffDays = Math.floor((now - date) / (1000 * 60 * 60 * 24));

  if (diffDays === 0) {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  if (diffDays === 1) {
    return 'Yesterday';
  }
  if (diffDays < 7) {
    return date.toLocaleDateString([], { weekday: 'short' });
  }
  return date.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
}

export default function MailsPage() {
  const {
    mails,
    unreadCount,
    selectedMail,
    selectMail,
    loading,
    error,
    fetchMails,
    markAllMailsRead,
  } = useMail();

  useEffect(() => {
    document.title = 'Mails · GUC Schedule';
  }, []);

  return (
    <section className={`mails-page${selectedMail ? ' has-selection' : ''}${mails.length === 0 ? ' is-empty' : ''}`} aria-labelledby="mails-heading">
      <header className="page-header-container mails-page-header">
        <div className="page-title-group">
          <h1 id="mails-heading">Mails</h1>
          <p className="page-subtitle" aria-live="polite">
            {unreadCount > 0 ? `${unreadCount} unread` : 'Official advising messages. You are all caught up.'}
          </p>
        </div>
        <div className="mails-header-actions">
          <button type="button" className="btn-secondary" onClick={fetchMails} disabled={loading}>
            Refresh
          </button>
          <button type="button" className="btn-primary" onClick={markAllMailsRead} disabled={unreadCount === 0 || loading}>
            Mark all as read
          </button>
        </div>
      </header>

      {error && <ErrorState title="Mails unavailable" message={error} onRetry={fetchMails} />}

      <div className="mails-inbox-layout">
        <section className="mails-list-panel" aria-label="Mail inbox list">
          {loading && mails.length === 0 ? (
            <LoadingSkeleton lines={6} label="Loading your mails" />
          ) : mails.length === 0 ? (
            <EmptyState title="Your mailbox is empty" description="No advising messages have been sent to your account yet." />
          ) : (
            <ul className="mails-items">
              {mails.map((mail) => {
                const isSelected = selectedMail?._id === mail._id;
                const isUnread = !mail.read;
                return (
                  <li key={mail._id}>
                    <button
                      type="button"
                      className={`mail-item${isUnread ? ' unread' : ''}${isSelected ? ' selected' : ''}`}
                      aria-current={isSelected || undefined}
                      onClick={() => selectMail(mail)}
                    >
                      <span className="mail-item-header">
                        <span className="mail-item-sender">
                          {isUnread && <span className="unread-dot" role="img" aria-label="Unread" />}
                          <span>{mail.sender || 'GUC Advising System'}</span>
                        </span>
                        <span className="mail-item-time">{formatMailDate(mail.sentAt)}</span>
                      </span>
                      <span className="mail-item-subject">{mail.subject}</span>
                      <span className="mail-item-preview">{mail.body}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="mails-detail-panel" aria-label="Selected mail message">
          {!selectedMail ? (
            <EmptyState title="No mail selected" description="Choose a message from the list to read it here." />
          ) : (
            <article>
              <button type="button" className="btn-ghost mails-back" onClick={() => selectMail(null)}>
                ← Back to inbox
              </button>
              <div className="mail-detail-header">
                <h2 className="mail-detail-subject">{selectedMail.subject}</h2>
                <p className="mail-detail-chips">
                  {selectedMail.type === 'advisor_added' && <StatusChip tone="success">Advisor added</StatusChip>}
                  {selectedMail.type === 'advisor_removed' && <StatusChip tone="warning">Advisor removed</StatusChip>}
                  <StatusChip tone={selectedMail.read ? 'neutral' : 'info'}>{selectedMail.read ? 'Read' : 'Unread'}</StatusChip>
                </p>

                <dl className="mail-meta">
                  <div>
                    <dt>From</dt>
                    <dd><strong>{selectedMail.sender || 'GUC Advising System'}</strong> &lt;no-reply@guc.edu.eg&gt;</dd>
                  </div>
                  <div>
                    <dt>To</dt>
                    <dd>{selectedMail.recipient?.email || 'You'}</dd>
                  </div>
                  {selectedMail.triggeredBy?.fullName && (
                    <div>
                      <dt>Coordinator</dt>
                      <dd>{selectedMail.triggeredBy.fullName}</dd>
                    </div>
                  )}
                  <div>
                    <dt>Date</dt>
                    <dd>
                      {formatDateTime(selectedMail.sentAt)}
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="mail-body-content">{selectedMail.body}</div>

              <p className="mail-detail-footer">
                <span>German University in Cairo, Advising Operations</span>
                <span>Message ID: {selectedMail._id}</span>
              </p>
            </article>
          )}
        </section>
      </div>
    </section>
  );
}
