import { calendarIntegrationService } from '../../../../services/calendarIntegrationService';
import { notificationService } from '../../../../services/notificationService';
import { ALL, N, S, listParam, mentions, plural } from './helpers';

// Actions every signed-in user has.
export const GENERAL_ACTIONS = [
  {
    id: 'read_notifications',
    roles: ALL,
    description: 'Read out my unread notifications',
    match: [['notification', 'alerts', 'anything new', 'whats new']],
    examples: ['Do I have any notifications?'],
    params: [],
    confirm: null,
    run: async () => {
      const data = await notificationService.getNotifications();
      const unread = (data.notifications || []).filter((n) => !n.isRead);
      if (!unread.length) return { reply: 'You have no unread notifications.' };
      const top = unread.slice(0, 3).map((n) => `${n.title}: ${n.message}`).join('\n\n');
      return { reply: `You have ${plural(unread.length, 'unread notification')}.\n\n${top}` };
    },
  },
  {
    id: 'mark_notifications_read',
    roles: ALL,
    description: 'Mark all my notifications as read',
    match: [['mark', 'clear', 'dismiss'], ['notification', 'all read', 'as read', 'alerts']],
    examples: ['Mark all my notifications as read'],
    params: [],
    confirm: () => 'Mark all your notifications as read?',
    run: async (params, ctx) => {
      await ctx.markAllNotificationsRead();
      return { reply: 'Done. All your notifications are marked as read.' };
    },
  },
  {
    id: 'mark_one_notification_read',
    roles: ALL,
    description: 'Mark one notification as read',
    match: [['mark', 'dismiss', 'clear'], ['notification about', 'notification from', 'one notification', 'that notification', 'the notification']],
    examples: ['Mark the notification about my schedule as read'],
    params: [
      listParam({
        name: 'notification',
        ask: 'Which notification?',
        extract: (text) => /\babout (.+?)(?: as read)?$/i.exec(text)?.[1] || null,
        load: async () => ((await notificationService.getNotifications()).notifications || []).filter((n) => !n.isRead),
        label: (n) => n.title,
        empty: 'You have no unread notifications.',
        find: (n, text) => mentions(`${n.title} ${n.message}`, ...String(text).split(/\s+/).filter((w) => w.length > 3)),
      }),
    ],
    confirm: (params, labels) => `Mark "${labels.notification}" as read?`,
    run: async ({ notification }) => {
      await notificationService.setReadStatus(notification._id || notification.id, true);
      return { reply: 'Marked as read.' };
    },
  },
  {
    id: 'log_out',
    roles: ALL,
    description: 'Sign me out of the website',
    match: [['log out', 'logout', 'sign out', 'signout', 'log me out', 'sign me out']],
    examples: ['Log me out'],
    params: [],
    confirm: () => 'Sign you out now?',
    run: async (params, ctx) => {
      await ctx.logout();
      return { reply: 'You are signed out.', navigate: '/login' };
    },
  },
  {
    id: 'sync_calendar',
    roles: [S, N],
    description: 'Connect my Google Calendar and sync my class schedule to it',
    match: [['sync', 'export', 'add', 'put', 'send', 'connect', 'link'], ['calendar', 'google']],
    examples: ['Sync my schedule to Google Calendar'],
    params: [],
    prepare: async (params) => {
      const connections = await calendarIntegrationService.getConnections();
      params.connected = (connections || []).some((c) => c.provider === 'google');
      return {};
    },
    confirm: (params) => (params.connected
      ? 'Sync your class schedule to Google Calendar now?'
      : 'Your Google Calendar is not connected yet. Open Google\'s sign-in page to connect it? Afterwards, ask me again to sync.'),
    run: async ({ connected }) => {
      if (!connected) {
        const { authorizationUrl } = await calendarIntegrationService.connect('google');
        if (!authorizationUrl) throw new Error('Google did not return a sign-in link.');
        window.location.assign(authorizationUrl);
        return { reply: 'Opening Google sign-in…' };
      }
      const result = await calendarIntegrationService.sync('google');
      return { reply: `Google Calendar synced: ${plural(result.eventCount, 'recurring event')}.` };
    },
  },
];
