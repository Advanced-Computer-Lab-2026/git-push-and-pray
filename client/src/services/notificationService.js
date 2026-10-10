import { apiClient } from './apiClient';

/**
 * Notification API Service (Requirement 5)
 *
 * Educational note:
 * Components never call axios directly. Keeping every URL here means that if an endpoint
 * changes, only this file changes. apiClient already attaches the session token to each call.
 */
export const notificationService = {
  /** GET /notifications -> { success, notifications, unreadCount } */
  async getNotifications() {
    const response = await apiClient.get('/notifications');
    return response.data;
  },

  /**
   * PATCH /notifications/:id/read -> { success, notification, unreadCount }
   * We send the exact state we want (true/false) instead of "toggle", so a double click
   * or an out-of-date screen can never leave the server in the opposite state.
   */
  async setReadStatus(id, isRead) {
    const response = await apiClient.patch(`/notifications/${id}/read`, { isRead });
    return response.data;
  },

  /** PATCH /notifications/mark-all-read -> { success, modifiedCount, unreadCount: 0 } */
  async markAllAsRead() {
    const response = await apiClient.patch('/notifications/mark-all-read');
    return response.data;
  },
};