import { useMail } from '../context/MailContext';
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

  return (
    <div className="mails-page-container">
      {/* Top Header */}
      <header className="mails-page-header">
        <div className="mails-header-title-group">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
              <h1 className="mails-title">Institutional Mails</h1>
              {unreadCount > 0 && (
                <span className="mails-unread-pill">
                  <span className="unread-dot" /> {unreadCount} unread
                </span>
              )}
            </div>
            <p className="mails-subtitle">
              Official system dispatches, including academic warnings and advising updates
            </p>
          </div>
        </div>

        <div className="mails-header-actions">
          <button
            type="button"
            className="mails-btn mails-btn-outline"
            onClick={fetchMails}
            disabled={loading}
            title="Refresh inbox"
          >
            <span>Refresh</span>
          </button>
          <button
            type="button"
            className="mails-btn mails-btn-primary"
            onClick={markAllMailsRead}
            disabled={unreadCount === 0 || loading}
            title="Mark all mails as read"
          >
            <span>Mark all as read</span>
          </button>
        </div>
      </header>

      {error && (
        <div className="mails-error-banner" role="alert">
          <span>{error}</span>
          <button
            type="button"
            onClick={fetchMails}
            style={{
              background: 'transparent',
              border: 'none',
              color: '#991b1b',
              cursor: 'pointer',
              fontWeight: 600,
              textDecoration: 'underline',
            }}
          >
            Retry
          </button>
        </div>
      )}

      {/* Main Inbox Two-Column Layout */}
      <div className="mails-inbox-layout">
        {/* Left Column: Mail List */}
        <section className="mails-list-panel" aria-label="Mail inbox list">
          <div className="mails-list-header">
            <h2 className="mails-list-title">Inbox ({mails.length})</h2>
            {unreadCount > 0 && (
              <span style={{ fontSize: '0.8rem', color: '#64748b', fontWeight: 600 }}>
                {unreadCount} unread
              </span>
            )}
          </div>

          <div className="mails-items-container">
            {loading && mails.length === 0 ? (
              <div className="mails-state-message">
                <div className="mails-spinner" />
                <p>Loading your mails…</p>
              </div>
            ) : mails.length === 0 ? (
              <div className="mails-state-message">
                <p style={{ margin: 0, fontWeight: 600, color: '#334155' }}>Your mailbox is empty</p>
                <p style={{ margin: 0, fontSize: '0.82rem', color: '#94a3b8' }}>
                  No advising dispatches have been sent to your account yet.
                </p>
              </div>
            ) : (
              mails.map((mail) => {
                const isSelected = selectedMail?._id === mail._id;
                const isUnread = !mail.read;

                return (
                  <button
                    key={mail._id}
                    type="button"
                    className={`mail-item ${isUnread ? 'unread' : ''} ${isSelected ? 'selected' : ''}`}
                    onClick={() => selectMail(mail)}
                  >
                    <div className="mail-item-header">
                      <span className="mail-item-sender">
                        {isUnread && <span className="unread-dot" title="Unread" />}
                        <span>{mail.sender || 'GUC Advising System'}</span>
                      </span>
                      <span className="mail-item-time">{formatMailDate(mail.sentAt)}</span>
                    </div>

                    <h3 className="mail-item-subject">{mail.subject}</h3>
                    <p className="mail-item-preview">{mail.body}</p>
                  </button>
                );
              })
            )}
          </div>
        </section>

        {/* Right Column: Full Selected Mail View */}
        <section className="mails-detail-panel" aria-label="Selected mail message">
          {!selectedMail ? (
            <div className="mail-detail-empty">
              <h2 className="mail-detail-empty-title">No mail selected</h2>
              <p className="mail-detail-empty-desc">
                Select an institutional email from the list on the left to read its full message and details.
              </p>
            </div>
          ) : (
            <article>
              <div className="mail-detail-header">
                <div className="mail-detail-title-row">
                  <h2 className="mail-detail-subject">{selectedMail.subject}</h2>
                  {selectedMail.type === 'advisor_added' && (
                    <span className="mail-type-badge added">Advisor Added</span>
                  )}
                  {selectedMail.type === 'advisor_removed' && (
                    <span className="mail-type-badge removed">Advisor Removed</span>
                  )}
                  {selectedMail.type === 'probation_warning' && (
                    <span className="mail-type-badge probation-warning">Academic Probation Warning</span>
                  )}
                </div>

                <div className="mail-metadata-card">
                  <span className="meta-label">From:</span>
                  <span className="meta-value">
                    <strong>{selectedMail.sender || 'GUC Advising System'}</strong> &lt;no-reply@guc.edu.eg&gt;
                  </span>

                  <span className="meta-label">To:</span>
                  <span className="meta-value">
                    {selectedMail.recipient?.email || 'You'}
                  </span>

                  {selectedMail.triggeredBy?.fullName && (
                    <>
                      <span className="meta-label">
                        {selectedMail.type === 'probation_warning' ? 'Issued by:' : 'Coordinator:'}
                      </span>
                      <span className="meta-value">
                        {selectedMail.triggeredBy.fullName}
                      </span>
                    </>
                  )}

                  <span className="meta-label">Date:</span>
                  <span className="meta-value">
                    {new Date(selectedMail.sentAt).toLocaleString('en-US', {
                      dateStyle: 'full',
                      timeStyle: 'medium',
                    })}
                  </span>

                  <span className="meta-label">Status:</span>
                  <span className="meta-value">
                    {selectedMail.read ? (
                      <span style={{ color: '#16a34a', fontWeight: 600 }}>
                        Read {selectedMail.readAt ? `(${new Date(selectedMail.readAt).toLocaleTimeString()})` : ''}
                      </span>
                    ) : (
                      <span style={{ color: 'var(--primary-dark)', fontWeight: 600 }}>Unread</span>
                    )}
                  </span>
                </div>
              </div>

              {selectedMail.type === 'probation_warning' && (
                <aside className="probation-warning-callout" role="note">
                  If you do not leave probation in the following semester, you may be exposed to
                  termination from the university.
                </aside>
              )}

              <div className="mail-body-content">
                {selectedMail.body}
              </div>

              <div className="mail-detail-footer">
                <span>German University in Cairo — Advising Operations</span>
                <span>Message ID: {selectedMail._id}</span>
              </div>
            </article>
          )}
        </section>
      </div>
    </div>
  );
}
