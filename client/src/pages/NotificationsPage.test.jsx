// Req 5: unread badge, mark one / all as read, kept in sync between the page and the header bell.
// Req 119 / 120: advisor and coordinator event labels in the inbox.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter } from 'react-router-dom';
import NotificationsPage from './NotificationsPage';
import NotificationBell from '../components/notifications/NotificationBell';
import { NotificationProvider } from '../context/NotificationContext';
import { notificationService } from '../services/notificationService';

vi.mock('../services/notificationService', () => ({
  notificationService: { getNotifications: vi.fn(), setReadStatus: vi.fn(), markAllAsRead: vi.fn() },
}));

// Two unread notifications (a coordinator one and an advisor one), two read ones.
const NOTIFICATIONS = [
  { _id: 'n1', title: 'Extra-hours request', message: 'Hana Student submitted a request.', category: 'advising', eventType: 'coordinator_extra_hours_submitted', isRead: false, createdAt: '2026-10-11T10:00:00Z' },
  { _id: 'n4', title: 'Advising student assigned', message: 'Hana Student was assigned to you.', category: 'advising', eventType: 'advisor_student_assigned', isRead: false, createdAt: '2026-10-11T09:00:00Z' },
  { _id: 'n2', title: 'Draft schedule ready for review', message: 'Review it.', category: 'advising', eventType: 'schedule_ready_for_review', link: '/my-schedule?scheduleId=schedule-1', isRead: true, createdAt: '2026-10-11T08:00:00Z' },
  { _id: 'n3', title: 'Wallet refund credited', message: 'Refund added.', category: 'system', isRead: true, createdAt: '2026-10-07T08:00:00Z' },
];

const renderInbox = () => render(
  <MemoryRouter>
    <NotificationProvider>
      <NotificationBell />
      <NotificationsPage />
    </NotificationProvider>
  </MemoryRouter>,
);

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('Notifications tab (Req 5)', () => {
  it('marks one notification as read and updates the page count and the bell badge together', async () => {
    notificationService.getNotifications.mockResolvedValue({ notifications: NOTIFICATIONS, unreadCount: 2 });
    notificationService.setReadStatus.mockResolvedValue({ unreadCount: 1 });
    renderInbox();

    expect(await screen.findByText('2 unread notifications')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Notifications, 2 unread' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Mark Extra-hours request as read' }));

    expect(await screen.findByText('1 unread notification')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Notifications, 1 unread' })).toBeInTheDocument();
    expect(notificationService.setReadStatus).toHaveBeenCalledWith('n1', true);
    expect(screen.getByRole('button', { name: 'Mark Extra-hours request as unread' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Mark Advising student assigned as read' })).toBeInTheDocument();
    expect(screen.getByText('Schedule ready for review')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open related page' })).toHaveAttribute(
      'href',
      '/my-schedule?scheduleId=schedule-1',
    );
  });

  it('labels coordinator request types and provides explicit dashboard navigation', async () => {
    notificationService.getNotifications.mockResolvedValue({ notifications: NOTIFICATIONS, unreadCount: 2 });
    renderInbox();

    expect(await screen.findByText('Extra-hours request', { selector: '.notifications-event-type' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '← Back to dashboard' })).toHaveAttribute('href', '/dashboard');
  });

  it('shows advisor event labels in the inbox and an explicit dashboard navigation link', async () => {
    notificationService.getNotifications.mockResolvedValue({ notifications: NOTIFICATIONS, unreadCount: 2 });
    renderInbox();

    expect(await screen.findByText('Student assignment', { selector: '.notifications-event-type' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '← Back to dashboard' })).toHaveAttribute('href', '/dashboard');
  });

  it('marks everything as read with one request', async () => {
    notificationService.getNotifications.mockResolvedValue({ notifications: NOTIFICATIONS, unreadCount: 2 });
    notificationService.markAllAsRead.mockResolvedValue({ modifiedCount: 2, unreadCount: 0 });
    renderInbox();

    fireEvent.click(await screen.findByRole('button', { name: 'Mark all as read' }));

    expect(await screen.findByText('You are all caught up.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Notifications, none unread' })).toBeInTheDocument();
    expect(notificationService.markAllAsRead).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: /^Mark (?!all ).+ as read$/ })).not.toBeInTheDocument();
  });

  it('reloads the real state from the server when marking fails', async () => {
    notificationService.getNotifications.mockResolvedValue({ notifications: NOTIFICATIONS, unreadCount: 2 });
    notificationService.setReadStatus.mockRejectedValue({ response: { data: { message: 'Database is not connected.' } } });
    renderInbox();

    fireEvent.click(await screen.findByRole('button', { name: 'Mark Extra-hours request as read' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Database is not connected.');
    await waitFor(() => expect(screen.getByText('2 unread notifications')).toBeInTheDocument());
    expect(notificationService.getNotifications).toHaveBeenCalledTimes(2);
  });
});
