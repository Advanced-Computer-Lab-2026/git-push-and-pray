import { useEffect, useMemo, useState } from 'react';
import { useMail } from '../context/MailContext';
import { useAuth } from '../context/AuthContext';
import LoadingState from '../components/common/LoadingState';
import PageHero from '../components/common/PageHero';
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

const ROLE_FILTERS = [
  { id: 'all', label: 'All Users' },
  { id: 'advisor', label: 'Advisors' },
  { id: 'coordinator', label: 'Coordinators' },
  { id: 'advising-student', label: 'Advising Students' },
  { id: 'normal-student', label: 'Normal Students' },
  { id: 'administrator', label: 'Administrators' },
];

function formatRoleLabel(role) {
  if (!role) return '';
  return String(role)
    .split('-')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function getReplyTargetEmail(mail, currentUser) {
  if (!mail) return '';
  if (mail.senderUser?.email && mail.senderUser.email.toLowerCase() !== currentUser?.email?.toLowerCase()) {
    return mail.senderUser.email;
  }
  if (mail.type === 'probation_warning') {
    const advisorEmail = currentUser?.studentProfile?.advisor?.email || currentUser?.studentProfile?.advisorEmail;
    return advisorEmail || 'seed.coordinator@guc.edu.eg';
  }
  if (mail.type === 'advisor_added' || mail.type === 'advisor_removed') {
    return mail.senderUser?.email || 'seed.coordinator@guc.edu.eg';
  }
  return '';
}

export default function MailsPage() {
  const mailCtx = useMail();
  const authCtx = useAuthSafe();
  const currentUser = authCtx?.user || null;

  const {
    mails = [],
    sentMails = [],
    unreadCount = 0,
    selectedMail,
    selectMail,
    loading,
    error,
    fetchMails,
    markAllMailsRead,
    sendMail,
    getRecipients,
    evaluateProbationWarnings,
  } = mailCtx;

  const [folder, setFolder] = useState('inbox');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusNotice, setStatusNotice] = useState('');

  // Compose modal state
  const [isComposeOpen, setIsComposeOpen] = useState(false);
  const [composeTo, setComposeTo] = useState('');
  const [composeSubject, setComposeSubject] = useState('');
  const [composeBody, setComposeBody] = useState('');
  const [composeParentId, setComposeParentId] = useState(null);
  const [composeSending, setComposeSending] = useState(false);
  const [composeError, setComposeError] = useState('');

  // Directory picker inside Compose modal
  const [directoryUsers, setDirectoryUsers] = useState([]);
  const [directorySearch, setDirectorySearch] = useState('');
  const [directoryRole, setDirectoryRole] = useState('all');
  const [loadingDirectory, setLoadingDirectory] = useState(false);
  const [evaluatingProbation, setEvaluatingProbation] = useState(false);

  const isCoordinatorOrAdmin =
    currentUser?.role === 'coordinator' || currentUser?.role === 'administrator';

  useEffect(() => {
    if (!isComposeOpen || typeof getRecipients !== 'function') return undefined;
    let active = true;
    setLoadingDirectory(true);
    getRecipients({
      q: directorySearch.trim() || undefined,
      role: directoryRole !== 'all' ? directoryRole : undefined,
    })
      .then((list) => {
        if (active) setDirectoryUsers(Array.isArray(list) ? list : []);
      })
      .catch(() => {
        if (active) setDirectoryUsers([]);
      })
      .finally(() => {
        if (active) setLoadingDirectory(false);
      });
    return () => {
      active = false;
    };
  }, [isComposeOpen, directorySearch, directoryRole, getRecipients]);

  const systemMailsCount = useMemo(
    () =>
      mails.filter((m) =>
        ['advisor_added', 'advisor_removed', 'probation_warning', 'password_reset_otp', 'system'].includes(
          m.type
        )
      ).length,
    [mails]
  );

  const displayedMails = useMemo(() => {
    let source = mails;
    if (folder === 'sent') {
      source = sentMails;
    } else if (folder === 'unread') {
      source = mails.filter((m) => !m.read);
    } else if (folder === 'system') {
      source = mails.filter((m) =>
        ['advisor_added', 'advisor_removed', 'probation_warning', 'password_reset_otp', 'system'].includes(
          m.type
        )
      );
    }

    const q = searchQuery.trim().toLowerCase();
    if (!q) return source;

    return source.filter((m) => {
      const fields = [
        m.subject,
        m.body,
        m.sender,
        m.senderUser?.fullName,
        m.senderUser?.email,
        m.recipient?.email,
        m.recipient?.fullName,
        m.triggeredBy?.fullName,
      ];
      return fields.some((val) => String(val || '').toLowerCase().includes(q));
    });
  }, [folder, mails, sentMails, searchQuery]);

  const openNewCompose = (prefill = {}) => {
    setComposeTo(prefill.to || '');
    setComposeSubject(prefill.subject || '');
    setComposeBody(prefill.body || '');
    setComposeParentId(prefill.parentMailId || null);
    setComposeError('');
    setIsComposeOpen(true);
  };

  const handleReply = (mail) => {
    if (!mail) return;
    const replyEmail = getReplyTargetEmail(mail, currentUser);
    const baseSubject = mail.subject || '';
    const replySubject = /^re:/i.test(baseSubject) ? baseSubject : `Re: ${baseSubject}`;
    const quotedHeader = `\n\n--- On ${new Date(mail.sentAt).toLocaleString()}, ${mail.sender || 'GUC Advising System'} wrote: ---\n${mail.body}`;
    openNewCompose({
      to: replyEmail,
      subject: replySubject,
      body: quotedHeader,
      parentMailId: mail._id,
    });
  };

  const toggleRecipientInTo = (email) => {
    const normalized = String(email || '').trim().toLowerCase();
    if (!normalized) return;
    const currentTokens = composeTo
      .split(/[,;]+/)
      .map((t) => t.trim())
      .filter(Boolean);
    const exists = currentTokens.some((t) => t.toLowerCase() === normalized);
    const nextTokens = exists
      ? currentTokens.filter((t) => t.toLowerCase() !== normalized)
      : [...currentTokens, normalized];
    setComposeTo(nextTokens.join(', '));
  };

  const handleSendCompose = async (event) => {
    event.preventDefault();
    if (typeof sendMail !== 'function') return;
    setComposeError('');

    const trimmedTo = composeTo.trim();
    const trimmedSubject = composeSubject.trim();
    const trimmedBody = composeBody.trim();

    if (!trimmedTo) {
      setComposeError('Please select or enter at least one recipient GUC email from the database.');
      return;
    }
    if (!trimmedSubject) {
      setComposeError('Please enter a subject for your email.');
      return;
    }
    if (!trimmedBody) {
      setComposeError('Please enter a message body.');
      return;
    }

    setComposeSending(true);
    try {
      const res = await sendMail({
        to: trimmedTo,
        subject: trimmedSubject,
        body: trimmedBody,
        parentMailId: composeParentId,
      });
      setStatusNotice(res?.message || 'Email sent successfully.');
      setIsComposeOpen(false);
      setComposeTo('');
      setComposeSubject('');
      setComposeBody('');
      setComposeParentId(null);
    } catch (err) {
      setComposeError(err.response?.data?.message || 'Failed to send email.');
    } finally {
      setComposeSending(false);
    }
  };

  const handleEvaluateProbation = async () => {
    if (typeof evaluateProbationWarnings !== 'function') return;
    setEvaluatingProbation(true);
    setStatusNotice('');
    try {
      const res = await evaluateProbationWarnings();
      setStatusNotice(res?.message || 'Completed probation warning evaluation (Req 118).');
    } catch (err) {
      setStatusNotice(err.response?.data?.message || 'Could not evaluate probation warnings.');
    } finally {
      setEvaluatingProbation(false);
    }
  };

  const selectedRecipientsSet = useMemo(
    () =>
      new Set(
        composeTo
          .split(/[,;]+/)
          .map((t) => t.trim().toLowerCase())
          .filter(Boolean)
      ),
    [composeTo]
  );

  return (
    <div className="mails-page-container">
      {/* Top Header */}
      <PageHero
        iconPath="/mails"
        title="Institutional Mails"
        subtitle="Communicate with students, advisors, coordinators, and administrators across the GUC database, and receive official Req 13 & Req 118 advising dispatches."
        titleClassName="mails-title"
        actions={(
          <>
            <button
              type="button"
              className="mails-btn mails-btn-primary"
              onClick={() => openNewCompose()}
              title="Compose a new email to any user in the database"
            >
              <span>+ Compose Mail</span>
            </button>
            {isCoordinatorOrAdmin && typeof evaluateProbationWarnings === 'function' && (
              <button
                type="button"
                className="mails-btn mails-btn-outline"
                onClick={handleEvaluateProbation}
                disabled={evaluatingProbation}
                title="Evaluate completed terms and dispatch Req 118 Academic Probation Warning emails"
              >
                <span>{evaluatingProbation ? 'Evaluating Req 118…' : 'Run Probation Check (Req 118)'}</span>
              </button>
            )}
            <button
              type="button"
              className="mails-btn mails-btn-outline"
              onClick={fetchMails}
              disabled={loading}
              title="Refresh mailbox"
            >
              <span>Refresh</span>
            </button>
            <button
              type="button"
              className="mails-btn mails-btn-outline"
              onClick={markAllMailsRead}
              disabled={unreadCount === 0 || loading}
              title="Mark all mails as read"
            >
              <span>Mark all as read</span>
            </button>
          </>
        )}
      >
        {unreadCount > 0 && (
          <span className="mails-unread-pill">
            <span className="unread-dot" /> {unreadCount} unread
          </span>
        )}
      </PageHero>

      {statusNotice && (
        <div className="mails-status-banner" role="status">
          <span>{statusNotice}</span>
          <button
            type="button"
            className="mails-banner-dismiss"
            onClick={() => setStatusNotice('')}
          >
            Dismiss
          </button>
        </div>
      )}

      {error && (
        <div className="mails-error-banner" role="alert">
          <span>{error}</span>
          <button
            type="button"
            onClick={fetchMails}
            style={{
              background: 'transparent',
              border: 'none',
              color: '#a8273f',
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
        {/* Left Column: Folder Tabs, Search, and Mail List */}
        <section className="mails-list-panel" aria-label="Mail inbox list">
          <div className="mails-folder-tabs" role="tablist" aria-label="Mailbox folders">
            <button
              type="button"
              role="tab"
              aria-selected={folder === 'inbox'}
              className={`mails-folder-tab ${folder === 'inbox' ? 'active' : ''}`}
              onClick={() => setFolder('inbox')}
            >
              Inbox ({mails.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={folder === 'sent'}
              className={`mails-folder-tab ${folder === 'sent' ? 'active' : ''}`}
              onClick={() => setFolder('sent')}
            >
              Sent ({sentMails.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={folder === 'unread'}
              className={`mails-folder-tab ${folder === 'unread' ? 'active' : ''}`}
              onClick={() => setFolder('unread')}
            >
              Unread ({unreadCount})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={folder === 'system'}
              className={`mails-folder-tab ${folder === 'system' ? 'active' : ''}`}
              onClick={() => setFolder('system')}
            >
              Alerts ({systemMailsCount})
            </button>
          </div>

          <div className="mails-search-bar">
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search mails by sender, recipient, or subject…"
              aria-label="Search mails"
              className="mails-search-input"
            />
          </div>

          <div className="mails-list-header">
            <h2 className="mails-list-title">
              {folder === 'inbox'
                ? `Inbox (${displayedMails.length})`
                : folder === 'sent'
                  ? `Sent (${displayedMails.length})`
                  : folder === 'unread'
                    ? `Unread (${displayedMails.length})`
                    : `System Alerts (${displayedMails.length})`}
            </h2>
            {unreadCount > 0 && (
              <span style={{ fontSize: '0.8rem', color: '#5a616b', fontWeight: 600 }}>
                {unreadCount} unread
              </span>
            )}
          </div>

          <div className="mails-items-container">
            {loading && displayedMails.length === 0 ? (
              <div className="mails-state-message">
                <LoadingState as="p" compact label="Loading your mails" />
              </div>
            ) : displayedMails.length === 0 ? (
              <div className="mails-state-message">
                <p style={{ margin: 0, fontWeight: 600, color: '#3a4048' }}>
                  {folder === 'sent' ? 'No sent emails yet' : 'Your mailbox is empty'}
                </p>
                <p style={{ margin: 0, fontSize: '0.82rem', color: '#a9b0b8' }}>
                  {folder === 'sent'
                    ? 'Click "+ Compose Mail" to send a message to any user in the database.'
                    : 'No advising dispatches or messages match this folder.'}
                </p>
              </div>
            ) : (
              displayedMails.map((mail) => {
                const isSelected = selectedMail?._id === mail._id;
                const isUnread = folder !== 'sent' && !mail.read;
                const displayParty =
                  folder === 'sent'
                    ? `To: ${mail.recipient?.fullName ? `${mail.recipient.fullName} <${mail.recipient.email}>` : mail.recipient?.email || 'Recipient'}`
                    : mail.sender || 'GUC Advising System';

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
                        <span>{displayParty}</span>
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
                Choose a message to read it, or click &ldquo;+ Compose Mail&rdquo; to email any user in the database.
              </p>
            </div>
          ) : (
            <article>
              <div className="mail-detail-header">
                <div className="mail-detail-title-row">
                  <h2 className="mail-detail-subject">{selectedMail.subject}</h2>
                  <div className="mail-detail-badges-actions">
                    {selectedMail.type === 'advisor_added' && (
                      <span className="mail-type-badge added">Advisor Added</span>
                    )}
                    {selectedMail.type === 'advisor_removed' && (
                      <span className="mail-type-badge removed">Advisor Removed</span>
                    )}
                    {selectedMail.type === 'probation_warning' && (
                      <span className="mail-type-badge probation-warning">Academic Probation Warning</span>
                    )}
                    {selectedMail.type === 'direct_message' && (
                      <span className="mail-type-badge direct">Direct Email</span>
                    )}
                    {selectedMail.type === 'password_reset_otp' && (
                      <span className="mail-type-badge otp">Security OTP</span>
                    )}
                    <button
                      type="button"
                      className="mails-btn mails-btn-outline mails-reply-btn"
                      onClick={() => handleReply(selectedMail)}
                    >
                      {selectedMail.type === 'probation_warning'
                        ? 'Contact Academic Advisor'
                        : selectedMail.type === 'advisor_added' || selectedMail.type === 'advisor_removed'
                          ? 'Reply to Coordinator'
                          : 'Reply'}
                    </button>
                  </div>
                </div>

                <div className="mail-metadata-card">
                  <span className="meta-label">From:</span>
                  <span className="meta-value">
                    <strong>{selectedMail.sender || 'GUC Advising System'}</strong>{' '}
                    &lt;{selectedMail.senderUser?.email || 'no-reply@guc.edu.eg'}&gt;
                    {selectedMail.senderUser?.role && (
                      <span className="mail-role-tag">{formatRoleLabel(selectedMail.senderUser.role)}</span>
                    )}
                  </span>

                  <span className="meta-label">To:</span>
                  <span className="meta-value">
                    {selectedMail.recipient?.fullName
                      ? `${selectedMail.recipient.fullName} <${selectedMail.recipient.email}>`
                      : selectedMail.recipient?.email || 'You'}
                  </span>

                  {selectedMail.triggeredBy?.fullName && (
                    <>
                      <span className="meta-label">
                        {selectedMail.type === 'probation_warning'
                          ? 'Issued by:'
                          : selectedMail.type === 'direct_message'
                            ? 'Sent by:'
                            : 'Coordinator:'}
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
                      <span style={{ color: '#0f8a5f', fontWeight: 600 }}>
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

      {/* Compose / Reply Email Modal */}
      {isComposeOpen && (
        <div
          className="mails-compose-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Compose institutional email"
        >
          <div className="mails-compose-modal">
            <div className="mails-compose-header">
              <div>
                <h2 className="mails-compose-title">Compose Institutional Email</h2>
                <p className="mails-compose-subtitle">
                  Send an email to any student, advisor, coordinator, or administrator in the GUC database.
                </p>
              </div>
              <button
                type="button"
                className="mails-compose-close"
                aria-label="Close compose dialog"
                onClick={() => setIsComposeOpen(false)}
              >
                ×
              </button>
            </div>

            <form onSubmit={handleSendCompose} className="mails-compose-form">
              <div className="mails-compose-field">
                <label htmlFor="compose-to">To (GUC Email or select from database directory below)</label>
                <input
                  id="compose-to"
                  type="text"
                  value={composeTo}
                  onChange={(e) => setComposeTo(e.target.value)}
                  placeholder="e.g. seed.coordinator@guc.edu.eg, seed.advisor1@guc.edu.eg"
                  className="mails-compose-input"
                />
              </div>

              {/* Database User Directory Picker */}
              <div className="mails-directory-picker">
                <div className="mails-directory-toolbar">
                  <input
                    type="search"
                    value={directorySearch}
                    onChange={(e) => setDirectorySearch(e.target.value)}
                    placeholder="Search database users by name, GUC email, or student ID…"
                    aria-label="Search database users"
                    className="mails-directory-search"
                  />
                  <div className="mails-directory-roles">
                    {ROLE_FILTERS.map((rf) => (
                      <button
                        key={rf.id}
                        type="button"
                        className={`mails-role-chip ${directoryRole === rf.id ? 'active' : ''}`}
                        onClick={() => setDirectoryRole(rf.id)}
                      >
                        {rf.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="mails-directory-list" role="listbox" aria-label="Database recipients">
                  {loadingDirectory ? (
                    <p className="mails-directory-empty">Loading database users…</p>
                  ) : directoryUsers.length === 0 ? (
                    <p className="mails-directory-empty">No matching users found in the database.</p>
                  ) : (
                    directoryUsers.map((u) => {
                      const isPicked = selectedRecipientsSet.has(String(u.email || '').toLowerCase());
                      return (
                        <button
                          key={u.id || u.email}
                          type="button"
                          className={`mails-directory-item ${isPicked ? 'selected' : ''}`}
                          onClick={() => toggleRecipientInTo(u.email)}
                        >
                          <div className="mails-directory-user">
                            <strong>{u.fullName}</strong>
                            <span>{u.email}</span>
                          </div>
                          <div className="mails-directory-meta">
                            {u.studentId && <span className="mails-student-id">{u.studentId}</span>}
                            <span className="mails-user-role">{formatRoleLabel(u.role)}</span>
                            <span className="mails-pick-indicator">{isPicked ? '✓ Added' : '+ Add'}</span>
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>

              <div className="mails-compose-field">
                <label htmlFor="compose-subject">Subject</label>
                <input
                  id="compose-subject"
                  type="text"
                  value={composeSubject}
                  onChange={(e) => setComposeSubject(e.target.value)}
                  placeholder="Enter email subject"
                  className="mails-compose-input"
                />
              </div>

              <div className="mails-compose-field">
                <label htmlFor="compose-body">Message</label>
                <textarea
                  id="compose-body"
                  rows={6}
                  value={composeBody}
                  onChange={(e) => setComposeBody(e.target.value)}
                  placeholder="Write your message here…"
                  className="mails-compose-textarea"
                />
              </div>

              {composeError && (
                <p className="mails-compose-error" role="alert">
                  {composeError}
                </p>
              )}

              <div className="mails-compose-actions">
                <button
                  type="button"
                  className="mails-btn mails-btn-outline"
                  onClick={() => setIsComposeOpen(false)}
                  disabled={composeSending}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="mails-btn mails-btn-primary"
                  disabled={composeSending}
                >
                  {composeSending ? 'Sending…' : 'Send Email'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

// Safe wrapper so tests rendering MailsPage without AuthProvider still work seamlessly
function useAuthSafe() {
  try {
    return useAuth();
  } catch {
    return null;
  }
}
