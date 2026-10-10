import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { notificationService } from '../services/notificationService';

const NotificationContext = createContext(null);

// How often we silently re-check the server for new notifications.
const POLL_INTERVAL_MS = 30000;

/**
 * Notification state provider (Requirement 5)
 *
 * Educational note:
 * - It is mounted by NotificationBell, which lives in AppShell and only renders for logged-in
 *   users. When the user logs out it unmounts, so this state is discarded and the next user
 *   starts clean (no chance of seeing the previous user's notifications).
 * - "Real-time" is achieved with polling (every 30s and whenever the tab regains focus). It is
 *   far simpler than WebSockets and plenty for an in-app inbox.
 */
export function NotificationProvider({ children }) {
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Counts how many read/unread requests are currently in flight. A ref (not state) is used
  // because changing it must NOT trigger a re-render, and it must be readable instantly.
  const pendingMutations = useRef(0);

  /** Loads the list + unread count from the server. */
  const fetchNotifications = useCallback(async () => {
    // If the user just clicked something, the screen is already ahead of the server.
    // Applying an older poll result now would make the UI flicker back, so skip it.
    if (pendingMutations.current > 0) return;

    try {
      const data = await notificationService.getNotifications();
      if (pendingMutations.current > 0) return; // a click happened while we were waiting
      setNotifications(data.notifications);
      setUnreadCount(data.unreadCount);
      setError('');
    } catch (err) {
      setError(err.response?.data?.message || 'Could not load notifications.');
    } finally {
      setLoading(false);
    }
  }, []);

  // Initial load + polling + refresh-on-focus. The returned cleanup stops the timers
  // when the provider unmounts (e.g. on logout) so nothing keeps calling the API.
  useEffect(() => {
    fetchNotifications();

    const intervalId = setInterval(() => {
      // No point polling for a tab nobody is looking at.
      if (document.visibilityState === 'visible') fetchNotifications();
    }, POLL_INTERVAL_MS);

    const handleFocus = () => fetchNotifications();
    window.addEventListener('focus', handleFocus);

    return () => {
      clearInterval(intervalId);
      window.removeEventListener('focus', handleFocus);
    };
  }, [fetchNotifications]);

  /**
   * Sets one notification to read/unread.
   * Optimistic update: the screen changes instantly, then the server confirms. If the request
   * fails we reload the real data from the server, which undoes the optimistic change.
   */
  const setReadStatus = useCallback(
    async (id, isRead) => {
      const target = notifications.find((item) => item._id === id);
      if (!target || target.isRead === isRead) return; // nothing to change

      pendingMutations.current += 1;
      let failed = false;

      setNotifications((list) =>
        list.map((item) =>
          item._id === id ? { ...item, isRead, readAt: isRead ? new Date().toISOString() : null } : item
        )
      );
      setUnreadCount((count) => Math.max(0, count + (isRead ? -1 : 1)));

      try {
        const data = await notificationService.setReadStatus(id, isRead);
        setUnreadCount(data.unreadCount); // the server's number is the source of truth
        setError('');
      } catch (err) {
        failed = true;
        setError(err.response?.data?.message || 'Could not update the notification.');
      } finally {
        pendingMutations.current -= 1;
      }

      if (failed) await fetchNotifications();
    },
    [notifications, fetchNotifications]
  );

  /** Flips the current state of one notification (read <-> unread). */
  const toggleRead = useCallback(
    (id) => {
      const target = notifications.find((item) => item._id === id);
      if (target) return setReadStatus(id, !target.isRead);
      return undefined;
    },
    [notifications, setReadStatus]
  );

  /** Marks everything as read with a single request. */
  const markAllAsRead = useCallback(async () => {
    if (unreadCount === 0) return;

    pendingMutations.current += 1;
    let failed = false;

    const readAt = new Date().toISOString();
    setNotifications((list) => list.map((item) => (item.isRead ? item : { ...item, isRead: true, readAt })));
    setUnreadCount(0);

    try {
      await notificationService.markAllAsRead();
      setError('');
    } catch (err) {
      failed = true;
      setError(err.response?.data?.message || 'Could not mark notifications as read.');
    } finally {
      pendingMutations.current -= 1;
    }

    if (failed) await fetchNotifications();
  }, [unreadCount, fetchNotifications]);

  const value = {
    notifications,
    unreadCount,
    loading,
    error,
    fetchNotifications,
    setReadStatus,
    toggleRead,
    markAllAsRead,
  };

  return <NotificationContext.Provider value={value}>{children}</NotificationContext.Provider>;
}

export function useNotifications() {
  const context = useContext(NotificationContext);
  if (!context) {
    throw new Error('useNotifications must be used within a NotificationProvider');
  }
  return context;
}