import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { mailService } from '../services/mailService';
import { useAuth } from './AuthContext';

const MailContext = createContext(null);

const POLL_INTERVAL_MS = 30000;

/**
 * Mail state provider (Requirements 3, 13 & 118 + User-to-User Institutional Email)
 *
 * Manages inbox mails, sent mails, unread counts, active selection, composing/sending,
 * and periodic polling. Automatically purges all state when user changes or logs out (Req 3).
 */
export function MailProvider({ children }) {
  const { user } = useAuth();
  const [mails, setMails] = useState([]);
  const [sentMails, setSentMails] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [selectedMail, setSelectedMail] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const pendingMutations = useRef(0);

  const fetchMails = useCallback(async () => {
    if (!user) {
      setMails([]);
      setSentMails([]);
      setUnreadCount(0);
      setSelectedMail(null);
      setError('');
      return;
    }

    if (pendingMutations.current > 0) return;

    try {
      const data = await mailService.getMails();
      if (pendingMutations.current > 0) return;
      const nextInbox = Array.isArray(data.mails) ? data.mails : [];
      const nextSent = Array.isArray(data.sentMails) ? data.sentMails : [];
      setMails(nextInbox);
      setSentMails(nextSent);
      setUnreadCount(data.unreadCount || 0);
      setError('');

      // Keep selectedMail in sync if it was already selected
      setSelectedMail((prev) => {
        if (!prev) return null;
        const updated =
          nextInbox.find((m) => m._id === prev._id) ||
          nextSent.find((m) => m._id === prev._id);
        return updated || prev;
      });
    } catch (err) {
      if (err.response?.status !== 401) {
        setError(err.response?.data?.message || 'Could not load mails.');
      }
    } finally {
      setLoading(false);
    }
  }, [user]);

  // Initial fetch and polling on window focus / interval; clear on logout (Req 3)
  useEffect(() => {
    if (!user) {
      setMails([]);
      setSentMails([]);
      setUnreadCount(0);
      setSelectedMail(null);
      setError('');
      return undefined;
    }

    setLoading(true);
    fetchMails();

    const intervalId = setInterval(() => {
      if (document.visibilityState === 'visible') {
        fetchMails();
      }
    }, POLL_INTERVAL_MS);

    const handleFocus = () => fetchMails();
    window.addEventListener('focus', handleFocus);

    return () => {
      clearInterval(intervalId);
      window.removeEventListener('focus', handleFocus);
    };
  }, [user, fetchMails]);

  /**
   * Mark a single inbox mail as read
   */
  const markMailRead = useCallback(
    async (id) => {
      const target = mails.find((m) => m._id === id);
      if (!target || target.read) return;

      pendingMutations.current += 1;
      let failed = false;

      // Optimistic update
      const readAt = new Date().toISOString();
      setMails((list) =>
        list.map((item) => (item._id === id ? { ...item, read: true, isRead: true, readAt } : item))
      );
      setUnreadCount((count) => Math.max(0, count - 1));
      setSelectedMail((prev) => (prev && prev._id === id ? { ...prev, read: true, isRead: true, readAt } : prev));

      try {
        const result = await mailService.markMailRead(id);
        setUnreadCount(result.unreadCount);
        setError('');
      } catch (err) {
        failed = true;
        setError(err.response?.data?.message || 'Could not mark mail as read.');
      } finally {
        pendingMutations.current -= 1;
      }

      if (failed) await fetchMails();
    },
    [mails, fetchMails]
  );

  /**
   * Mark all unread mails as read
   */
  const markAllMailsRead = useCallback(async () => {
    if (unreadCount === 0) return;

    pendingMutations.current += 1;
    let failed = false;

    const readAt = new Date().toISOString();
    setMails((list) =>
      list.map((item) => (item.read ? item : { ...item, read: true, isRead: true, readAt }))
    );
    setUnreadCount(0);
    setSelectedMail((prev) => (prev ? { ...prev, read: true, isRead: true, readAt } : null));

    try {
      await mailService.markAllMailsRead();
      setError('');
    } catch (err) {
      failed = true;
      setError(err.response?.data?.message || 'Could not mark all mails as read.');
    } finally {
      pendingMutations.current -= 1;
    }

    if (failed) await fetchMails();
  }, [unreadCount, fetchMails]);

  /**
   * Select a mail to view in full, automatically marking it read if it is an unread inbox mail
   */
  const selectMail = useCallback(
    (mail) => {
      if (!mail) {
        setSelectedMail(null);
        return;
      }
      setSelectedMail(mail);
      const isInboxMail = mails.some((item) => item._id === mail._id);
      if (isInboxMail && !mail.read) {
        markMailRead(mail._id);
      }
    },
    [mails, markMailRead]
  );

  /**
   * Compose and send an email to one or more users in the database
   */
  const sendMail = useCallback(
    async (payload) => {
      const response = await mailService.sendMail(payload);
      await fetchMails();
      return response;
    },
    [fetchMails]
  );

  /**
   * Fetch recipients directory from database
   */
  const getRecipients = useCallback(async (params = {}) => {
    return mailService.getRecipients(params);
  }, []);

  /**
   * Trigger Req 118 probation warnings evaluation
   */
  const evaluateProbationWarnings = useCallback(
    async (termId) => {
      const response = await mailService.evaluateProbationWarnings(termId);
      await fetchMails();
      return response;
    },
    [fetchMails]
  );

  const value = {
    mails,
    sentMails,
    unreadCount,
    selectedMail,
    setSelectedMail,
    selectMail,
    loading,
    error,
    fetchMails,
    markMailRead,
    markAllMailsRead,
    sendMail,
    getRecipients,
    evaluateProbationWarnings,
  };

  return <MailContext.Provider value={value}>{children}</MailContext.Provider>;
}

export function useMail() {
  const context = useContext(MailContext);
  if (!context) {
    throw new Error('useMail must be used within a MailProvider');
  }
  return context;
}
